import type { ComponentType } from 'react';
import type { PortalDef, TabDef } from '../shell';
import { PublicRight } from '../screens/public/Chrome';
import { Crypto } from '../screens/public/Crypto';
import { Home } from '../screens/public/Home';
import { LearnHub } from '../screens/public/LearnHub';
import { MoreHub } from '../screens/public/MoreHub';
import { Play } from '../screens/public/Play';
import { showGame } from '../flags';
import '../screens/public';

// The Explore portal: the website's public pages, with the chat and the sign-in in the bar at the top.
const tab = (id: string, label: string, icon: TabDef['icon'], root: ComponentType<any>, title?: string, mark?: boolean): TabDef => ({ id, label, icon, root, title, mark, right: PublicRight });
export const publicPortal: PortalDef = { id: 'explore', label: 'Explore', tabs: [
  tab('home', 'Home', 'home', Home, 'PiggyBank', true), tab('crypto', 'Crypto', 'coin', Crypto), tab('learn', 'Learn', 'sparkle', LearnHub), ...(showGame ? [tab('play', 'Play', 'wheel', Play, 'Prize game')] : []), tab('more', 'More', 'more', MoreHub)
] };
