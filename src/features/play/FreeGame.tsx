'use client';
import dynamic from 'next/dynamic';
import type { Route } from './lanes.ts';

const Game = dynamic(() => import('./RightNetwork'), { ssr: false, loading: () => <div className="rn rn--wait" aria-busy="true" /> });
export const FreeGame = ({ routes }: { routes: Route[] }) => <Game routes={routes} />;
