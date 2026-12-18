#!/usr/bin/env node
import { processIo, runCli } from './cli.ts'

process.exitCode = await runCli(process.argv.slice(2), processIo())
