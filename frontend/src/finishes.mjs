// One palette for the visible swatches and the build-time back-panel previews.
// Exact names matter: "Xám nhạt" and "Xám đậm" must not both match "Xám".
const palette={
  'đen':'#303136','đen classic':'#303136','đen tuyền':'#232429','đen không gian':'#292a31',
  'đen - xám':'#474952','trời đêm':'#252d3d','đen titan':'#38393e','titan đen':'#38393e',
  'xám':'#888e96','xám đậm':'#50555d','xám nhạt':'#c3cacf','xám titan':'#99978f','xám bóng':'#9198a3',
  'titan':'#b3ada5','titan tự nhiên':'#bcb5a9','bạc':'#d6dade','trắng':'#faf9f4','trắng classic':'#fafafa',
  'trắng ánh sao':'#f9f6ed','titan trắng':'#eeece6','sứ':'#efede5','kem':'#f5eace',
  'xanh':'#96c1e3','xanh đậm':'#344662','xanh navy':'#293756','xanh đen':'#203147',
  'xanh dương':'#719bca','xanh dương nhạt':'#b5cee7','xanh lưu ly':'#566cdf','xanh bóng':'#455780',
  'xanh sky blue':'#b7d7ef','xanh da trời':'#c5dff1','xanh titan':'#9aadc6','titan xanh':'#404b61',
  'băng thanh':'#d0e5ef','xanh lá':'#8eaf95','xanh lục':'#528574','xanh bơ':'#bbce9e',
  'xanh mint':'#aae0ce','xanh mòng két':'#438d8c','xanh tím':'#8580ba','tím':'#ac9bd4',
  'tím nhạt':'#deceed','tím oải hương':'#d4bde9','tím đen':'#45384f','tím cobalt':'#6755a5',
  'bts edition':'#8b69ae','đỏ rượu vang':'#7d3745','đỏ burgundy':'#752b3d','đỏ':'#bc293a',
  'hồng':'#efb9c6','cam vũ trụ':'#ed7c2d','cam':'#f18c49','vàng':'#e5c78f','vàng nhạt':'#f7ebc7',
  'vàng trắng':'#f4ebd7','titan vàng':'#d6b995','đồng':'#b67e67','vàng đồng':'#c08c76','nâu':'#896351'
}
export const finishKey=color=>(color||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase()
export function finishShade(color){
  const key=finishKey(color)
  return Object.hasOwn(palette,key)?palette[key]:undefined
}
