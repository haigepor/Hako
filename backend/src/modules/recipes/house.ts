// 每道菜按两人一餐写用量。封面键对应厨房分包随版本发布的本地素材，不是 OSS 资源 ID。
function dish(id: string, name: string, minutes: number, materials: [string,string][],
	steps: [string,string,number?][], tip: string) {
	return {
		id: 'hako-' + id, name, minutes, cover: '', sourceUrl: '', author: 'Hako', grade: '', tip,
		materials: materials.map(([name,unit]) => ({ name, unit })),
		steps: steps.map(([title,desc,timer]) => ({ title, desc, minutes: timer ?? 0, img: '' }))
	}
}

export const house = [
	dish('wings','可乐鸡翅',30,
		[['鸡翅中','8个'],['可乐','330ml'],['姜','3片'],['生抽','1勺'],['白芝麻','适量']],
		[
			['划刀','用厨房纸把鸡翅表面吸干，在肉厚的一面斜划两刀。'],
			['煎出油脂','鸡皮朝下平铺进锅，小火煎至表皮微黄，再翻面煎香。',5],
			['小火焖煮','放入姜片，沿锅边淋生抽，倒入可乐。煮开后盖盖转小火，中途翻面。',15],
			['收汁','确认鸡翅熟透后揭盖，转中火不断翻动。酱汁能挂住鸡翅时关火，撒上白芝麻。']
		], '可乐收浓后甜味会变重。喜欢清爽一点，可以把三分之一的可乐换成水。'),
	dish('tomato','番茄炒蛋',12,
		[['番茄','2个'],['鸡蛋','3个'],['小葱','1根'],['食用油','2勺'],['盐','适量']],
		[
			['备菜','一个番茄切小丁，另一个切成大块。葱切成葱花，鸡蛋加少许盐打散。'],
			['滑蛋','热锅放一勺油，倒入蛋液。用铲子从锅边向中间轻推，凝成大块就先盛出。'],
			['熬出茄汁','锅里再放一勺油，放入番茄丁，加一点盐，边炒边轻压出汁。',2],
			['拌匀出锅','放番茄块翻炒至边缘变软，倒回鸡蛋，裹匀茄汁炒熟，最后撒葱花。']
		], '番茄切两种大小，小丁出汁，大块保留口感。拌饭时可以多留一点汤汁。'),
	dish('greens','蒜蓉青菜',8,
		[['小青菜','1把'],['蒜','3瓣'],['食用油','1勺'],['盐','适量']],
		[
			['准备食材','青菜洗净沥干，菜梗和菜叶分开，蒜切成末。'],
			['爆香','热锅放油，先下半份蒜末，刚闻到香味就放入菜梗。'],
			['大火快炒','菜梗开始透亮时加入菜叶，大火翻炒至熟。关火前放入剩余蒜末和盐，翻匀装盘。']
		], '把蒜末分两次放，第一份炒出香气，最后一份保留清新的蒜味。'),
	dish('soup','玉米排骨汤',65,
		[['排骨','400克'],['玉米','1根'],['胡萝卜','1根'],['姜','3片'],['水','1200ml'],['盐','适量']],
		[
			['排骨焯水','排骨冷水下锅，煮开撇去浮沫，捞出用温水冲净。'],
			['炖出清汤','汤锅中放水、姜片和排骨，煮开后转小火，留一条盖缝慢炖。',30],
			['切配','玉米切成小段，胡萝卜去皮切滚刀块。'],
			['加入蔬菜','把玉米和胡萝卜放入汤中，再炖至肉熟透且能轻松脱骨。出锅前加盐调味。',25]
		], '慢炖时让汤面保持微微冒泡。若水分蒸发太多，沿锅边补热水。'),
	dish('rice','虾仁炒饭',15,
		[['米饭','2碗'],['虾仁','120克'],['鸡蛋','2个'],['玉米粒','2勺'],['豌豆','2勺'],['食用油','2勺'],['盐','适量']],
		[
			['准备配料','虾仁去虾线擦干，米饭拨松。玉米粒和豌豆煮熟沥干，鸡蛋打散。'],
			['先炒虾仁','热锅加一勺油，将虾仁平铺翻炒至熟透后盛起。'],
			['炒散米饭','再加一勺油，倒入蛋液，刚凝固时加入米饭。用铲背压散，翻炒至粒粒分明。',3],
			['合炒','倒回虾仁，放玉米粒和豌豆，加盐调味，炒匀至全部热透。']
		], '米饭偏湿时先摊开散去蒸汽。虾仁最后回锅，不容易炒老。')
]

// 旧菜品没有来源字段。只为菜名和整套做法相符的菜品提供展示用插画，不写入私人图库。
export function houseIllustration(name: string, steps: string[]) {
	const recipe = house.find(item => item.name === name)
	if (!recipe || steps.length !== recipe.steps.length) return
	const matches = recipe.steps.every(({ title, desc, minutes }, i) => {
		const timer = minutes ? '（' + minutes + ' 分钟）' : ''
		return steps[i] === title + timer + '：' + desc
	})
	return matches ? recipe.id : undefined
}

export const collections = [
	{ id: 'quick', name: '15 分钟快手菜', includes: (row: typeof house[number]) => row.minutes <= 15 },
	{ id: 'slow', name: '慢炖焖煮', includes: (row: typeof house[number]) => row.minutes >= 30 },
	{ id: 'egg', name: '鸡蛋料理', includes: (row: typeof house[number]) => row.materials.some(m => m.name === '鸡蛋') }
]

export function houseList(query = '') {
	return summaries(house.filter(row => row.name.includes(query) || row.materials.some(m => m.name.includes(query))))
}

export function summaries(rows: typeof house) {
	return rows
		.map(({ id,name,cover,minutes }) => ({ id,name,cover,minutes }))
}
