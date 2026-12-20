import type { FastifyInstance } from 'fastify'
import type { Auth } from './auth/http.ts'
import { profileRoutes } from './users/routes.ts'
import { familyRoutes } from './families/routes.ts'
import { coupleRoutes } from './families/couple-routes.ts'
import { tasteRoutes } from './users/taste.ts'
import { kitchenRoutes } from './kitchen/routes.ts'
import { recipeRoutes } from './recipes/routes.ts'
import { mealRoutes } from './meals/routes.ts'
import { recordRoutes } from './records/routes.ts'
import { imageRoutes } from './images/routes.ts'
import { dateRoutes } from './dates/routes.ts'
import { ledgerRoutes } from './ledger/routes.ts'
import { stopNoteRoutes, travelRoutes } from './travel/routes.ts'
import { notificationRoutes } from './notifications/routes.ts'
import { toolboxRoutes } from './toolbox.ts'
import { privateIdeaRoutes } from './ideas/routes.ts'
import { resumeCloudRoutes } from './cloud-ai.ts'

export async function privateRoutes(app: FastifyInstance, { auth }: { auth: Auth | null }) {
	app.decorateRequest('viewerId', '')
	app.addHook('onRequest', async (request, reply) => {
		if (!auth) return reply.code(503).send({ error: 'auth_not_configured' })
		// Only accept the signed Bearer credential, never an ambient browser cookie or client user ID.
		const authorization = request.headers.authorization
		const session = authorization && await auth.api.getSession({
			headers: { authorization }, query: { disableRefresh: true }
		})
		if (!session || session.user.banned) return reply.code(401).send({ error: 'unauthorized' })
		request.setDecorator('viewerId', session.user.id)
	})
	await app.register(profileRoutes)
	await app.register(resumeCloudRoutes)
	await app.register(tasteRoutes)
	await app.register(kitchenRoutes, { prefix: '/api/couples/:id' })
	await app.register(recipeRoutes, { prefix: '/api/recipes' })
	await app.register(mealRoutes, { prefix: '/api/couples/:id' })
	await app.register(familyRoutes)
	await app.register(coupleRoutes, { prefix: '/api/couples' })
	await app.register(recordRoutes, { prefix: '/api/couples/:id/records' })
	await app.register(imageRoutes)
	await app.register(dateRoutes, { prefix: '/api/couples/:id/dates' })
	await app.register(ledgerRoutes, { prefix: '/api/couples/:id/ledger' })
	await app.register(travelRoutes, { prefix: '/api/couples/:id/travel' })
	await app.register(stopNoteRoutes, { prefix: '/api/travel' })
	await app.register(notificationRoutes)
	await app.register(toolboxRoutes)
	await app.register(privateIdeaRoutes)
}
