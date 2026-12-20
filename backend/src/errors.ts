export class BusinessError extends Error {
	readonly statusCode: number
	constructor(status: number, code: string) {
		super(code)
		this.statusCode = status
	}
}
