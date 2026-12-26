// The config plugin for the bar at the top (rn/bar.tsx) on an iPhone: the system's large title goes into the bar as the page's own
// list scrolls. react-native-screens tells the bar which list that is only in its new containers; the kit's bar is the older
// one, which this makes ask for it. Without the plugin the bar still works: it takes the small title itself after a scroll.
// In app.json: "plugins": ["@almash/kit/native-app/bar-plugin"]. Nothing changes on Android.
const fs = require('node:fs');
const path = require('node:path');

const FROM = '- (void)updateContentScrollViewEdgeEffectsIfExists\n{\n';
const TO = `- (void)registerDescendantScrollView:(UIScrollView *)scrollView fromMarker:(UIView *)marker
{
  [self.controller setContentScrollView:scrollView forEdge:NSDirectionalRectEdgeTop];
  [self updateContentScrollViewEdgeEffectsIfExists];
  // a list that comes after its page was waiting starts under the small title: at its top the large one stands
  __weak UIScrollView *list = scrollView;
  __weak UINavigationController *nav = self.controller.navigationController;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 100 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
    UIScrollView *v = list;
    AlmashTitleEdge(nav);
    if (v == nil || v.isTracking || v.isDecelerating || v.contentOffset.y > 0 || !nav.navigationBar.prefersLargeTitles) return;
    [nav.navigationBar sizeToFit];
    [nav.view layoutIfNeeded];
    [v setContentOffset:CGPointMake(v.contentOffset.x, -v.adjustedContentInset.top) animated:NO];
  });
}

${FROM}`;

// React Native takes 0 for a list's top. Under the system's bar the top is above 0 by the bar's height, so any keyboard, and the one
// an iPhone Duo speaks of as it is opened, moved a page at its top up under its bar and hid the first line.
const TOP_FROM = '@implementation RNSScreenView {\n';
//
// Beside a tab rail or another page (iPad, an open iPhone Duo) the system gives the bar no margins, and the large title touched the
// line at its left. Then, and only then, the bar gets the margin it has on an iPhone, or its title is moved in by as much.
const TOP_TO = `static UILabel *AlmashBigTitle(UIView *view)
{
  if ([view isKindOfClass:UILabel.class] && ((UILabel *)view).font.pointSize >= 26) return (UILabel *)view;
  for (UIView *child in view.subviews) {
    UILabel *found = AlmashBigTitle(child);
    if (found != nil) return found;
  }
  return nil;
}

static void AlmashTitleEdge(UINavigationController *nav)
{
  static const CGFloat edge = 16;
  UINavigationBar *bar = nav.navigationBar;
  if (bar == nil || !bar.prefersLargeTitles || bar.effectiveUserInterfaceLayoutDirection == UIUserInterfaceLayoutDirectionRightToLeft) return;
  UILabel *title = AlmashBigTitle(bar);
  if (title == nil || CGRectGetMinX([title convertRect:title.bounds toView:bar]) >= edge / 2) return;
  NSDirectionalEdgeInsets margins = bar.directionalLayoutMargins;
  if (margins.leading < edge) {
    margins.leading = edge;
    margins.trailing = fmax(margins.trailing, edge);
    bar.directionalLayoutMargins = margins;
    [bar setNeedsLayout];
    [bar layoutIfNeeded];
    if (CGRectGetMinX([title convertRect:title.bounds toView:bar]) >= edge / 2) return;
  }
  UINavigationItem *item = nav.topViewController.navigationItem;
  UINavigationBarAppearance *(^moved)(UINavigationBarAppearance *) = ^UINavigationBarAppearance *(UINavigationBarAppearance *was) {
    if (was == nil || was.largeTitleTextAttributes[NSParagraphStyleAttributeName] != nil) return was;
    UINavigationBarAppearance *now = [was copy];
    NSMutableDictionary *words = [NSMutableDictionary dictionaryWithDictionary:was.largeTitleTextAttributes];
    NSMutableParagraphStyle *line = [NSMutableParagraphStyle new];
    line.firstLineHeadIndent = edge;
    line.headIndent = edge;
    words[NSParagraphStyleAttributeName] = line;
    now.largeTitleTextAttributes = words;
    return now;
  };
  item.standardAppearance = moved(item.standardAppearance);
  item.scrollEdgeAppearance = moved(item.scrollEdgeAppearance);
}

@interface AlmashListTop : NSObject
@end

@implementation AlmashListTop
+ (void)load
{
  Method m = class_getInstanceMethod([RCTScrollViewComponentView class], @selector(scrollTo:y:animated:));
  if (m == nil) return;
  void (*was)(id, SEL, double, double, BOOL) = (void (*)(id, SEL, double, double, BOOL))method_getImplementation(m);
  method_setImplementation(m, imp_implementationWithBlock(^(RCTScrollViewComponentView *me, double x, double y, BOOL animated) {
    UIScrollView *v = me.scrollView;
    CGFloat bar = v.adjustedContentInset.top;
    if (y < 0 && bar > 0 && v.contentInset.top <= 0 && v.contentInsetAdjustmentBehavior == UIScrollViewContentInsetAdjustmentAutomatic) {
      [me scrollToOffset:CGPointMake(x, fmax(y, -bar)) animated:animated];
    } else {
      was(me, @selector(scrollTo:y:animated:), x, y, animated);
    }
  }));
}
@end

${TOP_FROM}`;
const LAID_FROM = '- (void)viewDidLayoutSubviews\n{\n  [super viewDidLayoutSubviews];\n';
const LAID_TO = `${LAID_FROM}  AlmashTitleEdge(self.navigationController);\n`;
const HEAD_FROM = '#import "RNSScreen.h"\n';
const HEAD_TO = `${HEAD_FROM}#import <objc/runtime.h>\n`;

/** The changed file, or the same one when it has the change already. Stops the build when the library is no longer the one this was written for. */
function barFollows(source) {
  for (const [from, to] of [[HEAD_FROM, HEAD_TO], [TOP_FROM, TOP_TO], [LAID_FROM, LAID_TO], [FROM, TO]]) {
    if (source.includes(to)) continue;
    if (source.split(from).length !== 2) throw new Error("react-native-screens' RNSScreen.mm changed: update the kit's native-app/bar-plugin, or leave the plugin out");
    source = source.replace(from, () => to);
  }
  return source;
}

// The part that names the list (ScrollViewMarker) is only in an app built with this switch; without it a stand-in is built that cannot draw.
const SWITCH = "ENV['RNS_GAMMA_ENABLED'] = '1'\n";
const podSwitch = (podfile) => (podfile.includes(SWITCH) ? podfile : SWITCH + podfile);

module.exports = function withBar(config) {
  const { withDangerousMod } = require('expo/config-plugins');
  return withDangerousMod(config, ['ios', (c) => {
    const file = path.join(path.dirname(require.resolve('react-native-screens/package.json', { paths: [c.modRequest.projectRoot] })), 'ios', 'RNSScreen.mm');
    fs.writeFileSync(file, barFollows(fs.readFileSync(file, 'utf8')));
    const pods = path.join(c.modRequest.platformProjectRoot, 'Podfile');
    fs.writeFileSync(pods, podSwitch(fs.readFileSync(pods, 'utf8')));
    return c;
  }]);
};
module.exports.barFollows = barFollows;
module.exports.podSwitch = podSwitch;
