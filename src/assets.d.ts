// 图标为内联 SVG 组件，项目中没有 .svg 文件需要声明
declare module '*.png' {
  const value: string;
  export default value;
}