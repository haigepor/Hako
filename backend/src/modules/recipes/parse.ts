// Adapted from ruter/xiachufang-api items/{category,recipe,content}.py (Apache-2.0).
// TypeScript port: public pages only, validated IDs and media, no upstream pagination.
// See LICENSE.xiachufang-api.txt and https://github.com/ruter/xiachufang-api.
import { load } from 'cheerio/slim'
import { BusinessError } from '../../errors.ts'

export const origin = 'https://www.xiachufang.com'
export type Category = { id: string; name: string }
export type Recipe = { id: string; name: string; cover: string }

function page(html: string) {
	const $ = load(html)
	if (/滑动验证|安全验证|访问验证|验证码|captcha/i.test($('title').text()) || $('#captcha, #nocaptcha, #nc_1_wrapper').length) {
		throw new BusinessError(503, 'recipes_restricted')
	}
	$('script, style, noscript').remove()
	$('br').replaceWith('\n')
	return $
}

function photo(src?: string) {
	const url = src?.trim() ?? ''
	if (!/^(?:https?:)?\/\/(?:s\d+\.cdn\.xiachufang\.com|i\d+\.chuimg\.com)\//i.test(url)) return ''
	return 'https:' + url.slice(url.indexOf('//'))
}

export function parseCategories(html: string) {
	const $ = page(html)
	const sections = $('.category-container .cates-list').toArray().map(node => {
		const section = $(node)
		const groups = section.find('h4').toArray().map(title => {
			const items: Category[] = []
			$(title).next('ul').find('li a').each((_, link) => {
				const id = /^\/category\/(\d{1,16})\/$/.exec($(link).attr('href') ?? '')?.[1]
				const name = $(link).text().trim()
				if (id && name) items.push({ id, name })
			})
			return { name: $(title).text().trim(), items }
		}).filter(group => group.items.length)
		return { name: section.find('h3').first().text().trim(), groups }
	}).filter(section => section.groups.length)
	if (!sections.length) throw new BusinessError(502, 'recipes_unavailable')
	return sections
}

export function parseRecipes(html: string) {
	const $ = page(html)
	const items = new Map<string, Recipe>()
	$('.main-panel .normal-recipe-list > ul.list > li .recipe').each((_, node) => {
		const recipe = $(node)
		const id = /^\/recipe\/(\d{1,16})\/$/.exec(recipe.children('a').attr('href') ?? '')?.[1]
		const name = recipe.find('.info .name a').first().text().trim()
		const img = recipe.find('.cover img').first()
		if (id && name) items.set(id, { id, name, cover: photo(img.attr('data-src') || img.attr('src')) })
	})
	if (!items.size) throw new BusinessError(502, 'recipes_unavailable')
	return [...items.values()]
}

export function parseRecipe(html: string, id: string) {
	const $ = page(html)
	const panel = $('.main-panel').first()
	const name = panel.find('h1.page-title[itemprop="name"]').first().text().trim()
	const show = panel.find('.recipe-show').first()
	const cover = show.find('.cover img').first()
	const materials = panel.find('.ings table tr').toArray().map(node => ({
		name: $(node).find('td.name').text().trim(), unit: $(node).find('td.unit').text().trim()
	})).filter(item => item.name)
	const steps = panel.find('.steps > ol > li').toArray().map(node => {
		const img = $(node).find('img').first()
		return { desc: $(node).find('p').text().trim(), img: photo(img.attr('data-src') || img.attr('src')) }
	}).filter(step => step.desc || step.img)
	if (!name || !steps.length) throw new BusinessError(502, 'recipes_unavailable')
	return {
		id, name, cover: photo(cover.attr('data-src') || cover.attr('src')),
		author: show.find('[itemprop="author"], .author a').first().text().trim(),
		grade: show.find('.stats .score .number').first().text().trim(),
		materials, steps, tip: panel.find('.tip').first().text().trim(),
		sourceUrl: origin + '/recipe/' + id + '/'
	}
}
