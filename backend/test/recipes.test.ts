import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BusinessError } from '../src/errors.ts'
import { popularTopics } from '../src/modules/recipes/warmup.ts'
import { maxAge, recipeCache } from '../src/modules/recipes/cache.ts'
import { pageKey, publicPages, type RecipePage } from '../src/modules/recipes/list-snapshot.ts'
import { canonical } from '../src/modules/recipes/model.ts'
import { parseDetail, parseMobileDetail, parseList, searchPath, tryDouguo, updateSession } from '../src/modules/recipes/douguo.ts'
import { parseCategories, parseRecipe, parseRecipes } from '../src/modules/recipes/parse.ts'

// DOM contract from ruter/xiachufang-api items/*.py, not a live upstream test.
test('分类、列表只取数字 ID，对重复条目去重，忽略外链与上游分页', () => {
	const catalog = parseCategories(`<div class="category-container"><div class="cates-list">
		<div><h3>按食材</h3></div><div></div><div><h4>蛋类</h4><ul>
		<li><a href="/category/394/">鸡蛋</a></li><li><a href="#">无效</a></li>
		</ul></div></div></div>`)
	assert.deepEqual(catalog, [{ name: '按食材', groups: [{ name: '蛋类', items: [{ id: '394', name: '鸡蛋' }] }] }])
	const item = `<li><div class="recipe"><a href="/recipe/1052846/"><div class="cover">
		<img data-src="http://s2.cdn.xiachufang.com/egg.jpg"></div></a>
		<div class="info"><p class="name"><a> 蒸鸡蛋 </a></p></div></div></li>`
	const list = parseRecipes(`<div class="main-panel"><div class="normal-recipe-list">
		<ul class="list">${item}${item}${item.replace('/recipe/', 'https://example.org/recipe/')}</ul></div>
		<div class="pager"><a class="next" href="/category/394/?page=2">下一页</a></div></div>`)
	assert.deepEqual(list, [{ id: '1052846', name: '蒸鸡蛋', cover: 'https://s2.cdn.xiachufang.com/egg.jpg' }])
})

test('详情保留用量与换行，缺少作者留空，不返回站外图片', () => {
	const recipe = parseRecipe(`<div class="main-panel"><h1 class="page-title" itemprop="name">蒸鸡蛋</h1>
		<div class="recipe-show"><div class="cover"><img src="//i2.chuimg.com/egg.jpg"></div>
		<div class="ings"><table><tr><td class="name"><a>鸡蛋</a></td><td class="unit">一至两只</td></tr></table></div>
		<div class="steps"><ol><li><p>打散<br/>蒸熟</p><img src="https://i2.chuimg.com.example.org/a.jpg"></li></ol></div>
		</div></div>`, '1052846')
	assert.deepEqual(recipe, {
		id: '1052846', name: '蒸鸡蛋', author: '', grade: '', tip: '', cover: 'https://i2.chuimg.com/egg.jpg',
		materials: [{ name: '鸡蛋', unit: '一至两只' }], steps: [{ desc: '打散\n蒸熟', img: '' }],
		sourceUrl: 'https://www.xiachufang.com/recipe/1052846/'
	})
})

test('滑动验证与网页格式变化均不得返回空列表', () => {
	for (const parse of [parseCategories, parseRecipes, (html: string) => parseRecipe(html, '1')]) {
		assert.throws(() => parse('<title>滑动验证</title>'), { statusCode: 503, message: 'recipes_restricted' })
		assert.throws(() => parse('<html><body>不可用</body></html>'), { statusCode: 502, message: 'recipes_unavailable' })
	}
})

test('同义词归一化不合并不同烹饪方式', () => {
	assert.equal(canonical('西红柿炒鸡蛋'), canonical('番茄炒蛋'))
	assert.equal(canonical('马铃薯 丝'), canonical('土豆丝'))
	assert.notEqual(canonical('鸡蛋羹'), canonical('微波炉鸡蛋羹'))
})

test('豆果页面不可识别时交给备用数据，不能将验证页当作空结果', () => {
	assert.throws(() => parseList('<title>访问受限</title>'), { message: 'recipes_unavailable' })
	assert.throws(() => parseDetail('<h1>验证</h1>', '/cookbook/1.html'), { message: 'recipes_unavailable' })
})

test('豆果移动详情保留原始用量、换行与背景图，拒绝非菜谱域名', () => {
	const photo = 'https://cp1.douguo.com/upload/caiku/600_1.jpg'
	const html = `<h1>可乐鸡翅</h1><img class="header_pic" src="${photo}">
		<div class="cate-list"><a class="catelink"><b class="catename">老抽</b><span class="catenum">半勺</span></a></div>
		<ul class="detail-step"><li><a class="npic" style="background:url('${photo}') no-repeat"></a><p>加老抽<br>收汁</p></li>
		<li><a class="npic" style="background:url(https://example.org/1.jpg)"></a><p>装盘</p></li></ul>`
	const result = parseMobileDetail(html, '/cookbook/3358540.html')
	assert.equal(result.id, 'dg-3358540')
	assert.equal(result.cover, photo)
	assert.deepEqual(result.materials, [{ name: '老抽', unit: '半勺' }])
	assert.deepEqual(result.steps.map(s => [s.desc, s.img]), [['加老抽\n收汁', photo], ['装盘', '']])
	assert.throws(() => parseMobileDetail(html.replace('装盘', ''), '/cookbook/3358540.html'))
})

test('豆果匿名浏览按 Max-Age 滚动续期，接受清除指令且不保留其他 Cookie', () => {
	const start = Date.UTC(2026,11,20)
	const headers = new Headers()
	headers.append('Set-Cookie', 'XSRF-TOKEN=skip; Max-Age=432000')
	assert.equal(updateSession(undefined, headers, start), undefined)
	headers.append('Set-Cookie', 'laravel_session=first; expires=Sun, 20 Dec 2026 00:00:00 GMT; Max-Age=432000; HttpOnly')
	const first = updateSession(undefined, headers, start)
	assert.deepEqual(first, { cookie: 'laravel_session=first', expiresAt: Date.UTC(2026,11,25) })
	const next = updateSession(first, new Headers({ 'set-cookie':'laravel_session=next; max-age=432000' }), start + 86400000)
	assert.deepEqual(next, { cookie:'laravel_session=next', expiresAt: Date.UTC(2026,11,26) })
	assert.equal(updateSession(next, new Headers(), start), next)
	assert.equal(updateSession(next, new Headers({ 'set-cookie':'laravel_session=gone; Max-Age=0' }), start), undefined)
	assert.equal(updateSession(next, new Headers({ 'set-cookie':'laravel_session=old; Expires=Sun, 20 Dec 2026 00:00:00 GMT' }), start), undefined)
})

test('豆果搜索首屏不加尾斜杠，移动站和主站分别按 16 和 20 条翻页', () => {
	const base = '/caipu/' + encodeURIComponent('番茄炒蛋')
	assert.equal(searchPath('番茄炒蛋', 1), base)
	assert.equal(searchPath('番茄炒蛋', 2), base + '/0/20')
	assert.equal(searchPath('番茄炒蛋', 1, 'mobile'), base)
	assert.equal(searchPath('番茄炒蛋', 2, 'mobile'), base + '/16')
	assert.equal(searchPath('番茄炒蛋', 3, 'mobile'), base + '/32')
})

test('豆果移动搜索读取菜名、作者与下一页，不收录页外推荐', () => {
	const html = `<ul class="feed-recipe"><li class="menu-content">
		<a class="cooka flex" href="/cookbook/3358540.html">
			<img src="https://cp1.douguo.com/upload/caiku/e/e/9/260x220_eeec41d74c2434433be2122981046aa9.jpg" alt="可乐鸡翅的做法">
			<h2 class="recipe-name">可乐鸡翅</h2><div class="recipe-auth">丽珍de优雅煮食</div>
		</a></li></ul>
		<a href="/cookbook/1384596.html"><img src="https://cp1.douguo.com/upload/caiku/other.jpg" alt="其他推荐"></a>
		<a href="/caipu/可乐鸡翅/16"><div class="dg-next">点击查看下一页</div></a>`
	const { items, more } = parseList(html)
	assert.equal(items.length, 1)
	assert.equal(items[0].id, 'dg-3358540')
	assert.equal(items[0].name, '可乐鸡翅')
	assert.equal(items[0].byline, '丽珍de优雅煮食')
	assert.equal(more, true)
	assert.equal(parseList(html.split('<a href="/caipu/')[0]).more, false)
})

test('同一检索合并冷请求，过期后立即读旧值且只刷新一次，翻页不串结果', async () => {
	let now = 0
	const read = recipeCache<string>(3, 1000, () => now)
	let calls = 0
	const load = async () => String(++calls)
	const first = await Promise.all([read('鸡蛋/1', load), read('鸡蛋/1', load)])
	assert.equal(calls, 1)
	assert.deepEqual(first[0], { data: '1', cached: false })
	assert.deepEqual(first[0], first[1])
	assert.equal((await read('鸡蛋/2', load)).data, '2')
	assert.equal((await read('鸡蛋/1', load)).data, '1')
	now = 1100
	const refresh = async () => { calls++; return '更新' }
	const stale = await Promise.all([read('鸡蛋/1', refresh), read('鸡蛋/1', refresh)])
	assert.equal(calls, 3)
	assert.deepEqual(stale[0], { data: '1', cached: true })
	assert.deepEqual(stale[0], stale[1])
	await new Promise(resolve => setImmediate(resolve))
	assert.deepEqual(await read('鸡蛋/1', load), { data: '更新', cached: false })
})

test('刷新失败有冷却期，404 清除旧值，超过一天的结果不再返回', async () => {
	let now = 0
	const read = recipeCache<string>(2, 1000, () => now)
	const failure = async () => { throw new BusinessError(502, 'recipes_unavailable') }
	await read('a', async () => '原文')
	now = 2000
	assert.equal((await read('a', failure)).cached, true)
	await new Promise(resolve => setImmediate(resolve))
	let calls = 0
	const gone = async () => { calls++; throw new BusinessError(404, 'recipe_not_found') }
	await read('a', gone)
	assert.equal(calls, 0)
	now += 60000
	await read('a', gone)
	await new Promise(resolve => setImmediate(resolve))
	await assert.rejects(read('a', gone), { statusCode: 404 })
	await read('b', async () => '旧做法')
	now += 86400000
	await assert.rejects(read('b', failure), { statusCode: 502 })
})

test('预热保留固定入口，按搜索次数只补充前三个高频词', () => {
	const base = popularTopics(new Map())
	assert.deepEqual(base, ['', '快手菜', '鸡蛋', '炖菜', '鸡翅', '牛肉', '可乐鸡翅', '番茄炒蛋', '红烧肉'])
	assert.deepEqual(popularTopics(new Map([['清蒸鱼', 3], ['肉末茄子', 6], ['蛋炒饭', 8],
		['蒜蓉虾', 4], ['香菇滑鸡', 2]])), [...base, '蛋炒饭', '肉末茄子', '蒜蓉虾'])
})

test('旧磁盘快照不能遮住 Redis 中的新列表，读取不修改原始有效期', async () => {
	let now = 3000
	const read = recipeCache<string>(3, 1000, () => now, undefined, {
		async get() { return { data: '已预热', time: 2500 } },
		async set() {}, async remove() {}
	})
	read.restore('a', { time: 1000, data: '旧快照' }, true)
	let calls = 0
	const load = async () => { calls++; return '新内容' }
	assert.deepEqual(await read('a', load), { data: '已预热', cached: false })
	assert.equal(calls, 0)
	now = 3501
	assert.equal((await read('a', load)).cached, true)
	await new Promise(resolve => setImmediate(resolve))
	assert.equal(calls, 1)
})

test('共享菜谱按原始时间过期，同页合并查询，后台优先取另一进程刷新后的版本', async () => {
	let now = 1000
	let reads = 0
	const rows = new Map<string, { time: number; data: string }>()
	const store = {
		async get(key: string) { reads++; return rows.get(key) },
		async set(key: string, value: { time: number; data: string }) { rows.set(key, value) },
		async remove(key: string) { rows.delete(key) }
	}
	const create = () => recipeCache<string>(2, 1000, () => now, undefined, store)
	const first = create()
	await first('a', async () => '原菜谱')
	const second = create()
	const never = async () => assert.fail('不应回源')
	now = 1900
	const [a, b] = await Promise.all([second('a', never), second('a', never)])
	assert.equal(reads, 2)
	assert.deepEqual(a, { data: '原菜谱', cached: false })
	assert.deepEqual(a, b)
	now = 2100
	await first('a', async () => '更新后')
	await new Promise(resolve => setImmediate(resolve))
	assert.deepEqual(await second('a', never), { data: '原菜谱', cached: true })
	await new Promise(resolve => setImmediate(resolve))
	assert.equal((await second('a', never)).data, '更新后')
	now += 1100
	await second('a', async () => { throw new BusinessError(404, 'recipe_not_found') })
	await new Promise(resolve => setImmediate(resolve))
	assert.equal(rows.has('a'), false)
})

test('热门分页按最近访问保留，读取上一页路由不触发回源或续期', async () => {
	let now = 0
	const read = recipeCache<string>(2, 1000, () => now)
	await read('a', async () => 'mobile')
	await read('b', async () => 'desktop')
	await read('a', async () => '不应加载')
	await read('c', async () => 'ingredients')
	assert.equal(read.peek('a'), 'mobile')
	assert.equal(read.peek('b'), undefined)
	now = 86400000
	assert.equal(read.peek('a'), undefined)
})

test('移动站超时后主站的 404 不代表原菜谱已删除；全部缺失才清理，遇到访问限制立即停止', async () => {
	const unavailable = async () => { throw new BusinessError(502, 'recipes_unavailable') }
	const missing = async () => { throw new BusinessError(404, 'recipe_not_found') }
	const restricted = async () => { throw new BusinessError(503, 'recipes_restricted') }
	const success = async () => '原菜谱'
	await assert.rejects(tryDouguo([unavailable, missing]), { statusCode: 502 })
	await assert.rejects(tryDouguo([missing, missing]), { statusCode: 404 })
	await assert.rejects(tryDouguo([restricted, success]), { statusCode: 503 })
	assert.equal(await tryDouguo([missing, success]), '原菜谱')
})

test('冷启动缓存仅保存公开列表，不保留搜索词、临时字段、过期页或跨来源的续页', () => {
	const route = { site: 'mobile' } as const
	const item = { id: 'dg-3358540', name: '可乐鸡翅', key: '可乐鸡翅', byline: '丽珍de优雅煮食',
		cover: 'https://cp1.douguo.com/upload/caiku/e/e/9/260x220_eeec41d74c2434433be2122981046aa9.jpg' }
	const data: RecipePage = { route, items: [item], more: true }
	const now = 2 * maxAge
	const entry = { time: now, data, retryAt: now }
	const pages = publicPages(new Map([
		[pageKey('我的搜索', 1), entry],
		[pageKey('可乐鸡翅', 1), entry],
		[pageKey('可乐鸡翅', 2, route), entry],
		[pageKey('可乐鸡翅', 3, { site: 'desktop' }), entry],
		[pageKey('可乐鸡翅', 3, route), { ...entry, time: now - maxAge }]
	]), now)
	assert.deepEqual(pages, [{ match: 0, pages: [{ time: now, data }, { time: now, data }] }])
	const read = recipeCache<RecipePage>(2, 1000, () => now)
	read.restore('fresh', entry)
	read.restore('expired', { time: now - maxAge, data })
	read.restore('future', { time: now + 1000, data })
	assert.deepEqual(read.peek('fresh'), data)
	assert.equal(read.peek('expired'), undefined)
	assert.equal(read.peek('future'), undefined)
})
