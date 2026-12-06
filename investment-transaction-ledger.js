/* YUFA Finance investment transaction ledger.
 * Pure deterministic calculations; no storage mutation or network access.
 * Existing wallet grams and cost basis are treated as opening inventory.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.YufaInvestmentLedger = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const EPSILON = 1e-9;
  const finite = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const round = value => Math.round((value + Number.EPSILON) * 1e8) / 1e8;
  const normalizeMetal = value => {
    const metal = String(value || '').toLowerCase();
    return metal === 'gold' || metal === 'emas' ? 'gold' :
      metal === 'silver' || metal === 'perak' ? 'silver' : null;
  };
  // Asset ownership is tracked independently from the cash wallet used to settle it.
  const transactionWalletId = tx => String(tx && (
    tx.investmentWalletId || tx.investment_wallet_id || tx.assetWalletId ||
    tx.walletId || tx.wallet_id || tx.fromWalletId || tx.toWalletId || ''
  ));
  const isValidAssetTransaction = tx => {
    if (!tx || tx.deleted || tx.voided || tx.status === 'cancelled' || tx.status === 'void') return false;
    const asset = tx.investmentAsset || tx.assetTransaction || tx.asset;
    return !!(asset && normalizeMetal(asset.metal || tx.investmentMetal));
  };

  function calculate(wallet, transactions) {
    if (!wallet || String(wallet.type || '').toLowerCase() !== 'investment') {
      throw new TypeError('Dompet harus bertipe investment.');
    }
    const metal = normalizeMetal(wallet.investmentMetal);
    if (!metal) throw new TypeError('Jenis logam investasi harus emas atau perak.');

    const opening = wallet.investmentLedgerOpening || {
      grams: finite(wallet.investmentGrams),
      buyPricePerGram: finite(wallet.investmentBuyPricePerGram)
    };
    let grams = Math.max(0, finite(opening.grams));
    let costBasis = grams * Math.max(0, finite(opening.buyPricePerGram));
    let realizedProfitLoss = 0;
    const audits = [];
    const rows = (Array.isArray(transactions) ? transactions : [])
      .filter(tx => isValidAssetTransaction(tx) && transactionWalletId(tx) === String(wallet.id))
      .slice()
      .sort((a,b) => String(a.date || a.createdAt || '').localeCompare(String(b.date || b.createdAt || '')) ||
        String(a.id || '').localeCompare(String(b.id || '')));

    for (const tx of rows) {
      const asset = tx.investmentAsset || tx.assetTransaction || tx.asset;
      if (normalizeMetal(asset.metal || tx.investmentMetal) !== metal) continue;
      const action = String(asset.action || tx.type || '').toLowerCase();
      const isBuy = ['buy','purchase','income','pemasukan'].includes(action);
      const isSell = ['sell','sale','expense','pengeluaran'].includes(action);
      if (!isBuy && !isSell) continue;
      const weight = finite(asset.grams);
      const total = finite(asset.totalPrice);
      const price = finite(asset.pricePerGram) || (weight > EPSILON ? total / weight : 0);
      if (!(weight > 0) || !(price > 0) || !Number.isFinite(price)) {
        audits.push({ transactionId:tx.id, valid:false, reason:'invalid-asset-values' });
        continue;
      }
      if (isBuy) {
        const nextGrams = grams + weight;
        costBasis = nextGrams > EPSILON
          ? (costBasis + weight * price) / nextGrams * nextGrams
          : 0;
        grams = nextGrams;
        audits.push({ transactionId:tx.id, valid:true, action:'buy', gramsDelta:weight,
          pricePerGram:price, realizedProfitLoss:0, realizedProfitLossPercent:null });
      } else {
        if (weight > grams + EPSILON) {
          audits.push({ transactionId:tx.id, valid:false, reason:'insufficient-grams', availableGrams:grams });
          continue;
        }
        const averageCost = grams > EPSILON ? costBasis / grams : 0;
        const pnl = (price - averageCost) * weight;
        const pnlPercent = averageCost > EPSILON ? (price / averageCost - 1) * 100 : null;
        grams = Math.max(0, grams - weight);
        costBasis = Math.max(0, costBasis - averageCost * weight);
        realizedProfitLoss += pnl;
        audits.push({ transactionId:tx.id, valid:true, action:'sell', gramsDelta:-weight,
          pricePerGram:price, averageCostPerGram:averageCost, realizedProfitLoss:pnl,
          realizedProfitLossPercent:Number.isFinite(pnlPercent) ? pnlPercent : null });
      }
    }
    return {
      walletId:String(wallet.id), metal, grams:round(grams),
      averageBuyPricePerGram:grams > EPSILON ? round(costBasis / grams) : 0,
      remainingCostBasis:round(costBasis), realizedProfitLoss:round(realizedProfitLoss),
      audits
    };
  }

  function previewSale(wallet, grams, salePricePerGram) {
    const available = Math.max(0, finite(wallet && wallet.investmentGrams));
    const weight = finite(grams), price = finite(salePricePerGram);
    const cost = finite(wallet && wallet.investmentBuyPricePerGram);
    if (!(weight > 0) || !(price > 0)) return { valid:false, reason:'invalid-values' };
    if (weight > available + EPSILON) return { valid:false, reason:'insufficient-grams', availableGrams:available };
    if (!(cost > 0)) return { valid:true, grams:weight, realizedProfitLoss:null,
      realizedProfitLossPercent:null, note:'Modal awal belum diisi.' };
    const pnl = (price-cost)*weight;
    return { valid:true, grams:weight, realizedProfitLoss:round(pnl),
      realizedProfitLossPercent:round((price/cost-1)*100) };
  }

  function filterTransactions(transactions, options) {
    const opts = options || {};
    const walletId = opts.walletId && opts.walletId !== 'all' ? String(opts.walletId) : null;
    const type = String(opts.type || 'all').toLowerCase();
    const query = String(opts.query || '').trim().toLocaleLowerCase('id-ID');
    return (Array.isArray(transactions) ? transactions : []).filter(tx => {
      if (tx.deleted || tx.voided || tx.status === 'cancelled' || tx.status === 'void') return false;
      if (walletId) {
        const assetWallet = transactionWalletId(tx);
        const cashWallet = String(tx.walletId || tx.wallet_id || '');
        const from = String(tx.fromWalletId || tx.from_wallet_id || '');
        const to = String(tx.toWalletId || tx.to_wallet_id || '');
        if (assetWallet !== walletId && cashWallet !== walletId && from !== walletId && to !== walletId) return false;
      }
      const rawType = String(tx.type || '').toLowerCase();
      const asset = tx.investmentAsset || tx.assetTransaction || tx.asset;
      const action = String(asset && asset.action || '').toLowerCase();
      const normalizedType = ['buy','purchase'].includes(action) ? 'expense' :
        ['sell','sale'].includes(action) ? 'income' :
        (rawType === 'transfer' ? 'transfer' :
          (['income','pemasukan'].includes(rawType) ? 'income' :
          (['expense','pengeluaran'].includes(rawType) ? 'expense' : rawType)));
      if (type !== 'all' && normalizedType !== type) return false;
      if (query) {
        const walletRows = Array.isArray(opts.wallets) ? opts.wallets : [];
        const walletName = id => walletRows.find(wallet => String(wallet.id) === String(id))?.name || '';
        const haystack = [tx.note,tx.description,tx.category,tx.walletName,tx.fromWalletName,tx.toWalletName,
          walletName(tx.walletId),walletName(tx.toWalletId),walletName(tx.investmentWalletId),
          asset && asset.metal,asset && asset.identity].filter(Boolean).join(' ').toLocaleLowerCase('id-ID');
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  return Object.freeze({ calculate, previewSale, filterTransactions, normalizeMetal });
});
