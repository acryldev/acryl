const LAUNCHER_PACKAGE = '@acryldev/launcher'

export function controlCenterManifest(manifest, libraryRange) {
  const electronVersion = manifest.peerDependencies?.electron
  return {
    ...manifest,
    name: 'ACRYL',
    dependencies: { ...manifest.dependencies, [LAUNCHER_PACKAGE]: libraryRange },
    ...(typeof electronVersion === 'string'
      ? { devDependencies: { ...manifest.devDependencies, electron: electronVersion } }
      : {}),
  }
}
