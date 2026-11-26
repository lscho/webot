/**
 * Public package manifest and plugin display types, with no runtime exports.
 * @module @webot/package-manifest
 */

export type {
  ClientModuleStylesheetDescriptor,
  ClientModuleStyleContext,
  ClientModuleMeta,
  ClientModuleMetaFactory,
  ClientBundleRequire,
  ClientModuleFactory,
  WebotClientModuleManifest,
} from './client-module.ts'

export type {
  WebotBundleManifest,
  WebotClientManifest,
  WebotEnginesManifest,
  WebotManifest,
  WebotPackageManifest,
  WebotProfileManifest,
  LocalizedText,
  PluginLocalizedMeta,
} from './types.ts'
