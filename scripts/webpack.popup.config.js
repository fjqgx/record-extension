const path = require('path');
const { merge } = require('webpack-merge');
const common = require('./webpack.base.config.js');


module.exports = merge(common, {
  entry: './src/index.tsx',
  output: {
    path: path.resolve(__dirname, '../extension/pages/main'),
    filename: 'js/[name].[chunkhash:8].js',
    clean: true,
    publicPath: './', 
  },
});