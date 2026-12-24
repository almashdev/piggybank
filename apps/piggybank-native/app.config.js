// app.json is the whole configuration. The home screen widget is added only with PB_WIDGET=1: its shared storage can be proved
// only with a signed build on a phone, and until then no build may carry a widget that could show an empty box.
const GROUP = 'group.cards.piggybank.app';
module.exports = ({ config }) => {
  if (process.env.PB_WIDGET !== '1') return config;
  return {
    ...config,
    ios: { ...config.ios, entitlements: { ...config.ios?.entitlements, 'com.apple.security.application-groups': [GROUP] } },
    plugins: [...(config.plugins ?? []), '@bacons/apple-targets', './plugins/withCardWidget'],
    extra: { ...config.extra, flags: { ...config.extra?.flags, widget: true } }
  };
};
