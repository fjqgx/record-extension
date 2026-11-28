// 声明 CSS 模块（项目使用 webpack + style-loader/css-loader，仅用 .css）
declare module '*.css' {
  const classes: { readonly [key: string]: string }
  export default classes
}