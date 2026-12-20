export interface UserProfile {
	userId: string
	username: string | null
	role: string | null
	email: string | null
	emailVerified: boolean
	hasPassword: boolean
	wechatBound: boolean
	nickname: string
	avatarUrl: string | null
	bio: string | null
	birthday: string | null
}

export interface EmailAccount {
	username: string
	email: string
	password: string
}
