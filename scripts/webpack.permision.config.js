const path = require('path');
const { merge } = require('webpack-merge');
const common = require('./webpack.base.config.js');


module.exports = merge(common, {
  entry: './src/pages/permision/index.ts',
  output: {
    path: path.resolve(__dirname, '../extension/pages/permision'),
    filename: 'index.js',
    clean: true,
    publicPath: './', 
  },
});