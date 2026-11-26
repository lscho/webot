#!/usr/bin/env node

import { Context } from '@webot/cordis'
import { pathToFileURL } from 'node:url'
import Loader from '@webot/cordis-plugin-loader'

const ctx = new Context()
ctx.baseUrl = pathToFileURL(process.cwd()).href + '/'

await ctx.plugin(Loader)
await ctx.loader.create({
  name: '@webot/cordis-plugin-include',
  config: {
    path: './cordis.yml',
  },
})
