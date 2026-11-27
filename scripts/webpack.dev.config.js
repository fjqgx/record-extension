const path = require('path');
const { merge } = require('webpack-merge');
const common = require('./webpack.base.config.js');


module.exports = merge(common, {
  entry: './src/index.tsx',
  output: {
    path: path.resolve(__dirname, '../dist'),
    filename: 'js/[name].[chunkhash:8].js',
    clean: true,
    publicPath: '/', 
  },
  mode: 'development',
  devtool: 'inline-source-map',
  devServer: {
    static: {
      directory: path.join(__dirname, '../public'), // 静态文件目录
    },
    port: 3000, // 端口号
    open: true, // 启动后自动打开浏览器
    hot: true, // 启用热模块替换 (HMR)
    compress: true, // 启用 gzip 压缩
    historyApiFallback: true, // 支持前端路由（如 react-router）的 HTML5 History API
  }
});