const path = require('path');
const { merge } = require('webpack-merge');
const common = require('./webpack.base.config.js');


module.exports = merge(common, {
  entry: './src/pages/offscreen/index.ts',
  output: {
    path: path.resolve(__dirname, '../extension/pages/offscreen'),
    filename: 'index.js',
    clean: true,
    publicPath: './', 
  },
});