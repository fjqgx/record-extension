/// <reference types="vite/client" />

// 声明 CSS 模块
declare module '*.css' {
  const classes: { readonly [key: string]: string }
  export default classes
}

// 如果需要支持其他样式文件，可以继续添加
declare module '*.scss' {
  const classes: { readonly [key: string]: string }
  export default classes
}

declare module '*.less' {
  const classes: { readonly [key: string]: string }
  export default classes
}