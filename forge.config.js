const { FusesPlugin } = require('@electron-forge/plugin-fuses');
const { FuseV1Options, FuseVersion } = require('@electron/fuses');

module.exports = {
  packagerConfig: {
    asar: true,
    name: 'SpiceIn',
    executableName: 'SpiceIn',
    icon: './build-resources/icon',
    // Ship SumatraPDF alongside the app so the print handler can send a
    // generated PDF straight to the printer. It lands in the app's resources
    // folder (process.resourcesPath) at runtime.
    extraResource: [
      './node_modules/pdf-to-printer/dist/SumatraPDF-3.4.6-32.exe',
    ],
    // Keep the packaged asar lean — exclude source code, dev artifacts, and
    // stray files that sometimes sit in the project root. The runtime only
    // needs dist/, dist-electron/, package.json, and production node_modules.
    ignore: [
      /^\/src($|\/)/,
      /^\/electron($|\/)/,
      /^\/build-resources($|\/)/,
      /^\/out($|\/)/,
      /^\/public($|\/)/,
      /^\/\.claude($|\/)/,
      /^\/\.git($|\/)/,
      /\.zip$/,
      /^\/app-.*\.log$/,
      /^\/.*\.md$/,
      /^\/.*\.txt$/,
      /^\/tsconfig.*\.json$/,
      /^\/vite\.config\.(ts|js|d\.ts)$/,
      /^\/tailwind\.config\.ts$/,
      /^\/postcss\.config\.js$/,
      /^\/components\.json$/,
      /^\/electron-builder\.json$/,
      /^\/forge\.config\.js$/,
      /^\/test_triggers\.js$/,
      /^\/index\.html$/,
      /^\/package-lock\.json$/,
      // The SumatraPDF binary is shipped via extraResource; keep the duplicate
      // copy inside node_modules out of the asar to keep it lean.
      /node_modules[\\/]pdf-to-printer[\\/]dist[\\/]SumatraPDF-.*\.exe$/,
    ],
  },
  rebuildConfig: {},
  hooks: {
    prePackage: async () => {
      const { execFileSync } = require('child_process');
      const path = require('path');
      const nodeExe = process.execPath;
      const viteBin = path.join(__dirname, 'node_modules', 'vite', 'bin', 'vite.js');
      const tscBin = path.join(__dirname, 'node_modules', 'typescript', 'bin', 'tsc');
      // tsc runs FIRST so the compiled .js next to each .ts in electron/ is
      // up-to-date before vite-plugin-electron resolves any main-process
      // imports (Node's module resolution favours .js over .ts when both
      // exist, so a stale .js would otherwise mask the fresh .ts).
      console.log('Building Electron main process (tsc)...');
      execFileSync(nodeExe, [tscBin, '--project', 'tsconfig.node.json'], { stdio: 'inherit', cwd: __dirname });
      console.log('Running Vite build (renderer + main bundle)...');
      execFileSync(nodeExe, [viteBin, 'build'], { stdio: 'inherit', cwd: __dirname });
    }
  },
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'SpiceIn',
        authors: 'Jatin Khatri',
        description: 'Spice Stock Inventory Management',
        exe: 'SpiceIn.exe',
        setupExe: 'SpiceIn-Setup.exe',
        noMsi: true,
        remoteReleases: '',
      },
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin'],
    },
    {
      name: '@electron-forge/maker-deb',
      config: {},
    },
    {
      name: '@electron-forge/maker-rpm',
      config: {},
    },
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-auto-unpack-natives',
      config: {},
    },
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};
