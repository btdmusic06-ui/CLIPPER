/**
 * CLIPEX is free for now: the pricing page shows one free offer and upgrade prompts are hidden.
 * Build with NEXT_PUBLIC_CLIPEX_FREE=0 to bring paid plans back. The backend switch that
 * actually lifts plan limits is CLIPPER_FREE_MODE (see clipper/accounts.py).
 */
export const CLIPEX_FREE = process.env.NEXT_PUBLIC_CLIPEX_FREE !== '0';

/** What every account gets while CLIPEX is free (the Business plan's limits). */
export const FREE_OFFER = [
  'Every feature, including AI Producer, dubbing, FCPXML export, teams and the MCP server',
  'Exports up to 4K, with a small CLIPEX mark',
  '1,500 processing minutes a month',
  'No card needed',
];
