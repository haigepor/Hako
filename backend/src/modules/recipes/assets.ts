export const directory = new URL('../../../data/recipes/', import.meta.url)
export const imageDir = new URL('images/', directory)

export function imageName(path: string) {
	if (!/^(?:steps|overview|ai-generated)\/[\w（）-]+(?:\/step_\d+)?\.jpg$/.test(path)) throw Error('未知图片路径：' + path)
	return path.normalize('NFKC').replace(/[()]/g, '').replaceAll('/', '_').replace(/\.jpg$/, '.webp')
}
