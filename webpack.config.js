const path = require('path');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const BrowserSyncPlugin = require('browser-sync-webpack-plugin');

class InjectHashedBundlePlugin {
  apply(compiler) {
    const { Compilation, sources } = compiler.webpack;
    compiler.hooks.thisCompilation.tap('InjectHashedBundlePlugin', (compilation) => {
      compilation.hooks.processAssets.tap(
        {
          name: 'InjectHashedBundlePlugin',
          stage: Compilation.PROCESS_ASSETS_STAGE_SUMMARIZE
        },
        (assets) => {
          const mainEntry = compilation.entrypoints.get('main');
          const bundleFile = mainEntry && mainEntry.getFiles().find((file) => file.endsWith('.js'));
          const htmlAsset = assets['index.html'];
          if (bundleFile && htmlAsset) {
            const updatedHtml = htmlAsset.source().toString().replace('bundle.js', bundleFile);
            compilation.updateAsset('index.html', new sources.RawSource(updatedHtml));
          }
        }
      );
    });
  }
}

module.exports = {
  mode: 'development',
  entry: './src/cella.ts',
  devtool: 'inline-source-map',
  target: 'web',
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: 'ts-loader',
        exclude: /node_modules/
      }
    ]
  },
  resolve: {
    extensions: [ '.tsx', '.ts', '.js' ]
  },
  output: {
    filename: 'bundle.[contenthash:8].js',
    chunkFilename: '[name].[contenthash:8].js',
    path: path.resolve(__dirname, 'dist'),
    clean: true
  },
  plugins: [
    new CopyWebpackPlugin({
      patterns: [
        { from: 'static' }
      ]
    }),
    new InjectHashedBundlePlugin(),
    new BrowserSyncPlugin({
        host: 'localhost',
        port: 9080,
        server: { baseDir: ['dist'] }
    })
  ]  
};




