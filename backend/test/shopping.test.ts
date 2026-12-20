import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Ingredient, MenuItem } from '../src/schema.ts'
import { calculate, changeShopping, progress, remaining } from '../src/modules/meals/shopping.ts'

function dish(portions: number, ingredients: Ingredient[] = [{ name:'鸡蛋', amount:4, unit:'个' }]): MenuItem {
	return {
		dishId:'omelette', name:'煎蛋', minutes:10, ingredients, steps:[], coverImageId:null,
		selectedBy:['cook'], portions, tags:[], note:''
	}
}

test('已备数量随需求变化保留，过期勾选不能确认新增需求', () => {
	const initial = calculate([dish(2)],[])
	const { id } = initial[0]
	changeShopping(initial,{ action:'check',id,bought:true,expectedAmount:8 })
	const more = calculate([dish(3)],initial)
	assert.equal(more[0].prepared,8)
	assert.equal(remaining(more[0]),4)
	assert.equal(more[0].needsReview,true)
	assert.equal(more[0].bought,false)
	assert.throws(() => changeShopping(more,{ action:'check',id,bought:true,expectedAmount:8 }),/meal_version_conflict/)
	const smaller = calculate([dish(1)],more)
	assert.equal(smaller[0].bought,true)
	assert.equal(smaller[0].needsReview,false)
	assert.equal(remaining(calculate([dish(3)],smaller)[0]),4)
	changeShopping(more,{ action:'check',id,bought:true,expectedAmount:12 })
	assert.equal(more[0].needsReview,false)
	assert.equal(progress(more).ready,true)
	assert.equal(progress(more,[dish(1,[])]).ready,false)
	assert.equal(progress([]).ready,false)
	changeShopping(more,{ action:'check',id,bought:false })
	assert.equal(remaining(more[0]),12)
})

test('本餐少买不影响菜谱；移除、重算、恢复保留调整', () => {
	const recipe = dish(2)
	const initial = calculate([recipe],[])
	const { id } = initial[0]
	changeShopping(initial,{ action:'edit',id,ingredient:{ name:'鸡蛋', unit:'个', amount:3 } })
	assert.equal(recipe.ingredients[0].amount,4)
	assert.equal(initial[0].extra,-5)
	const less = calculate([dish(1)],initial)
	assert.equal(less[0].amount,0)
	assert.equal(less[0].bought,true)
	changeShopping(less,{ action:'remove',id })
	const more = calculate([dish(3)],less)
	assert.equal(progress(more).total,0)
	changeShopping(more,{ action:'restore',id })
	assert.equal(more[0].amount,7)
	assert.equal(progress(more).missing,1)
	assert.deepEqual(calculate([],more),[])
})

test('相同单位及可换算单位合并，仅更新对应食材；兼容旧版勾选', () => {
	const recipe = dish(1,[{ name:'土豆',unit:'个',amount:2 },{ name:'土豆',unit:'kg',amount:0.5 }])
	const rows = calculate([recipe],[])
	const [whole,weight] = rows
	delete weight.prepared
	weight.bought = true
	const add = { action:'add' as const,ingredient:{ name:'土豆',unit:'克',amount:100 } }
	assert.throws(() => changeShopping(rows,add),/confirm_ingredient_merge/)
	changeShopping(rows,{ ...add,merge:true })
	assert.equal(rows.length,2)
	assert.equal(weight.amount,600)
	assert.equal(remaining(weight),100)
	assert.equal(whole.needsReview,false)
	const manual = calculate([],rows)
	assert.equal(manual.length,1)
	assert.equal(manual[0].amount,100)
	changeShopping(manual,{ action:'remove',id:weight.id })
	assert.equal(progress(manual).total,0)
	changeShopping(manual,{ action:'restore',id:weight.id })
	assert.equal(progress(manual).total,1)
})

test('移除后撤销恢复原进度，重新输入则只买新数量，旧勾选失效', () => {
	const rows = calculate([],[])
	const add = (amount: number) => changeShopping(rows,{ action:'add',merge:true,ingredient:{ name:'白醋',unit:'瓶',amount } })
	add(3)
	const { id } = rows[0]
	changeShopping(rows,{ action:'check',id,bought:true })
	changeShopping(rows,{ action:'remove',id })
	changeShopping(rows,{ action:'restore',id })
	assert.equal(remaining(rows[0]),0)
	assert.equal(rows[0].amount,3)
	changeShopping(rows,{ action:'remove',id })
	add(2)
	assert.equal(rows.length,1)
	assert.equal(rows[0].amount,2)
	assert.equal(remaining(rows[0]),2)
	assert.equal(rows[0].needsReview,false)
	assert.throws(() => changeShopping(rows,{ action:'check',id,bought:true,expectedAmount:2 }),/ingredient_not_found/)
	add(1)
	assert.equal(rows[0].amount,3)
})

test('已移除的配方食材重新输入时保留来源，不重复加上原需求', () => {
	const rows = calculate([dish(2)],[])
	changeShopping(rows,{ action:'remove',id:rows[0].id })
	changeShopping(rows,{ action:'add',merge:true,ingredient:{ name:'鸡蛋',amount:3,unit:'个' } })
	assert.equal(rows[0].amount,3)
	assert.equal(rows[0].extra,-5)
	assert.equal(rows[0].sources.length,1)
	assert.equal(calculate([dish(3)],rows)[0].amount,7)
})

test('移除释放手动添加名额，恢复时同样检查名额', () => {
	const rows = calculate([],[])
	const add = (name: string) => changeShopping(rows,{ action:'add',ingredient:{ name,amount:1,unit:'份' } })
	for (let n = 0; n < 100; n++) add('食材' + n)
	const { id } = rows[0]
	assert.throws(() => add('番茄'),/ingredient_limit/)
	changeShopping(rows,{ action:'remove',id })
	add('番茄')
	assert.equal(progress(rows).total,100)
	assert.throws(() => changeShopping(rows,{ action:'restore',id }),/ingredient_limit/)
})
