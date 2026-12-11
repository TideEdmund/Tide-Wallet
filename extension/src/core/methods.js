// Engine methods the side panel may call (bg.js and the demo shim take the list from here so it never drifts).
// Internal methods (_tick, on, ready, peekRequest, pendingCount) and site methods (site*) are not included.
export const PANEL_METHODS = new Set(['status', 'getState', 'createVault', 'importVault', 'unlock', 'lock', 'revealPhrase', 'resetWallet', 'recoverVault', 'eraseWallet', 'setAutolock', 'setMode', 'confirmBackup',
  'setActiveWallet', 'listWallets', 'createWallet', 'renameWallet', 'importAccount', 'removeAccount', 'listChains', 'rpcStatus', 'listTokens', 'getFavorites', 'toggleFavorite', 'getLastSwap', 'getRecentSwaps', 'getBalances', 'getPrices', 'getPriceChart', 'getActivity',
  'swapQuote', 'swapExecute', 'bridgeCompare', 'bridgeExecute', 'bridgeStatus', 'listBridges', 'transferQuote', 'transferExecute',
  'listAgents', 'listTemplates', 'createAgent', 'updateAgent', 'addAllowed', 'pauseAgent', 'resumeAgent', 'killAgent', 'removeAgent', 'stopAllAgents', 'agentReport', 'resetDay', 'startAgents', 'stopAgents',
  'agentPropose', 'agentSwap', 'dryRun', 'simulateAgent', 'listApprovals', 'approve', 'cancel', 'listReceipts',
  'listPlans', 'approvePlan', 'rejectPlan', 'pausePlan', 'resumePlan', 'cancelPlan', 'listOrders', 'approveOrder', 'rejectOrder', 'pauseOrder', 'resumeOrder', 'cancelOrder', 'agentPnl', 'startTradeSession', 'stopTradeSession', 'tradeSessionStatus',
  'listConnects', 'approveConnect', 'rejectConnect', 'disconnectSite', 'listSites', 'removeSite', 'listContacts', 'saveContact', 'removeContact', 'checkAddress', 'getChainHistory', 'getPass', 'tideCheck']);
