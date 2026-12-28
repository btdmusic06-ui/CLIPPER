/**
 * CLIPEX is free for now: the pricing page shows one free offer and upgrade prompts are hidden.
 * Build with NEXT_PUBLIC_CLIPEX_FREE=0 to bring paid plans back. The backend switch that
 * actually lifts plan limits is CLIPPER_FREE_MODE (see clipper/accounts.py).
 */
export const CLIPEX_FREE = process.env.NEXT_PUBLIC_CLIPEX_FREE !== '0';

/** What every account gets while CLIPEX is free (features and technical limits of the Business configuration). */
export const FREE_OFFER = [
  'Available editing tools, including AI Producer, dubbing, FCPXML export, teams and the MCP server where supported',
  'Exports up to 4K, with a small CLIPEX mark',
  'No processing credits or subscription required; engine and file limits still apply',
  'No card needed',
];
