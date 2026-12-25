import type { ComponentType } from 'react';
import type { PortalDef, TabDef } from '../shell';
import { publicRight } from '../screens/public/Chrome';
import { Crypto } from '../screens/public/Crypto';
import { Home } from '../screens/public/Home';
import { LearnHub } from '../screens/public/LearnHub';
import { MoreHub } from '../screens/public/MoreHub';
import { Play } from '../screens/public/Play';
import { showGame } from '../flags';
import '../screens/public';

// The Explore portal: the website's public pages, with the chat and the sign-in in the bar at the top.
const page = (name: string, path: string): TabDef['beside'] => ({ name, params: { path } });
const tab = (id: string, label: string, icon: TabDef['icon'], root: ComponentType<any>, beside: TabDef['beside'], title?: string, mark?: boolean): TabDef => ({ id, label, icon, root, title, mark, beside, right: publicRight });
export const publicPortal: PortalDef = { id: 'explore', label: 'Explore', tabs: [
  tab('home', 'Home', 'home', Home, page('HowItWorks', '/how-it-works'), 'PiggyBank', true), tab('crypto', 'Crypto', 'coin', Crypto, 'Choose a coin to read about it here.'), tab('learn', 'Learn', 'sparkle', LearnHub, page('Guide', '/guide')), ...(showGame ? [tab('play', 'Play', 'wheel', Play, page('LegalItem', '/legal/terms'), 'Prize game')] : []), tab('more', 'More', 'more', MoreHub, page('About', '/about'))
] };
