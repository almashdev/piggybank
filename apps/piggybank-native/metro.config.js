// The Expo defaults, and one rule: the sample build's recorded answers (src/demo) go into a build only with PB_DEMO=1, and
// never into one made by the store build service.
const { getDefaultConfig } = require('expo/metro-config');
const demo = process.env.PB_DEMO === '1';
if (demo && process.env.EAS_BUILD) throw new Error('PB_DEMO is for Simulator pictures only, never for a store build.');
const config = getDefaultConfig(__dirname);
const before = config.resolver.resolveRequest;
config.resolver.resolveRequest = (ctx, name, platform) => (!demo && /(^|\/)answers\.json$/.test(name) ? { type: 'empty' } : (before ?? ctx.resolveRequest)(ctx, name, platform));
module.exports = config;
