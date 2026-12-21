// 仅放随应用版本发布的公开装饰图；私有媒体仍由 api/images 鉴权。
const path = '/hako/ui/v3/'
let origin = 'https://img.haioup.top'
// #ifdef H5
if (__HAKO_LOCAL_API__) origin = __HAKO_LOCAL_API__
// #endif
export const artwork = origin + path
export const kitchenArt = artwork + 'kitchen/'
