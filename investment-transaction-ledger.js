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
  // Keep the ledger's eligibility rules aligned with the financial engine:
  // pending, voided, cancelled, deleted, and rejected records never mutate holdings.
  const EXCLUDED_TRANSACTION_STATUSES = new Set([
    'pending', 'void', 'voided', 'cancelled', 'canceled', 'deleted', 'rejected'
  ]);
  const isExcludedTransaction = tx => {
    if (!tx || typeof tx !== 'object' || Array.isArray(tx)) return true;
    const status = String(tx.status || '').trim().toLowerCase();
    return EXCLUDED_TRANSACTION_STATUSES.has(status) ||
      tx.deleted === true || tx.voided === true || tx.isDeleted === true;
  };
  const isValidAssetTransaction = tx => {
    if (isExcludedTransaction(tx)) return false;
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
    const openingPrice = Math.max(0, finite(opening.buyPricePerGram));
    let costBasisKnown = grams <= EPSILON || openingPrice > 0;
    let costBasis = costBasisKnown ? grams * openingPrice : null;
    let realizedProfitLoss = 0;
    let realizedProfitLossKnown = true;
    const audits = [];
    const rows = (Array.isArray(transactions) ? transactions : [])
      .filter(tx => isValidAssetTransaction(tx) && transactionWalletId(tx) === String(wallet.id))
      .slice()
      .sort((a,b) => String(a.date || '').localeCompare(String(b.date || '')) ||
        String(a.createdAt || '').localeCompare(String(b.createdAt || '')) ||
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
      const statedPrice = finite(asset.pricePerGram);
      const price = statedPrice || (weight > EPSILON ? total / weight : 0);
      const calculatedTotal = weight * price;
      const grossValue = total > 0 ? total : calculatedTotal;
      const rawFee = asset.feeAmount === undefined || asset.feeAmount === null ? 0 : Number(asset.feeAmount);
      const feeAmount = rawFee;
      const totalTolerance = Math.max(0.5, calculatedTotal * 1e-8);
      const settlementValue = isBuy ? grossValue + feeAmount : grossValue - feeAmount;
      const hasRecordedCashAmount = tx.amount !== undefined && tx.amount !== null && String(tx.amount).trim() !== '';
      const recordedCashAmount = hasRecordedCashAmount ? Number(tx.amount) : settlementValue;
      const cashTolerance = Math.max(0.5, Math.abs(settlementValue) * 1e-8);
      if (!(weight > 0) || !(price > 0) || !Number.isFinite(price) ||
          !Number.isFinite(calculatedTotal) || !Number.isFinite(grossValue) ||
          !Number.isFinite(feeAmount) || feeAmount < 0 || feeAmount > 999999999999999 ||
          (isSell && feeAmount >= grossValue) ||
          !Number.isFinite(settlementValue) || settlementValue <= 0 ||
          !Number.isFinite(recordedCashAmount) || recordedCashAmount <= 0 ||
          Math.abs(recordedCashAmount - settlementValue) > cashTolerance ||
          (total > 0 && statedPrice > 0 && Math.abs(calculatedTotal - total) > totalTolerance)) {
        audits.push({ transactionId:tx.id, valid:false, reason:'invalid-asset-values' });
        continue;
      }
      // totalPrice is the gross metal value. The fee is capitalized on buys and
      // deducted from net sale proceeds. The recorded cash movement must reconcile.
      const transactionValue = recordedCashAmount;
      const effectivePrice = transactionValue / weight;
      if (isBuy) {
        grams += weight;
        if (costBasisKnown) costBasis += transactionValue;
        audits.push({ transactionId:tx.id, valid:true, action:'buy', gramsDelta:weight,
          pricePerGram:effectivePrice, statedPricePerGram:price, transactionValue,
          grossTransactionValue:grossValue, feeAmount,
          realizedProfitLoss:0, realizedProfitLossPercent:null, costBasisKnown });
      } else {
        if (weight > grams + EPSILON) {
          audits.push({ transactionId:tx.id, valid:false, reason:'insufficient-grams', availableGrams:grams });
          continue;
        }
        if (!costBasisKnown) {
          grams = Math.max(0, grams - weight);
          realizedProfitLossKnown = false;
          audits.push({ transactionId:tx.id, valid:true, action:'sell', gramsDelta:-weight,
            pricePerGram:effectivePrice, statedPricePerGram:price, transactionValue,
            grossTransactionValue:grossValue, feeAmount,
            averageCostPerGram:null, realizedProfitLoss:null,
            realizedProfitLossPercent:null, costBasisKnown:false,
            note:'Modal awal tidak diketahui; realized P/L tidak dapat dihitung tanpa mengarang basis biaya.' });
          if (grams <= EPSILON) {
            grams = 0;
            costBasis = 0;
            costBasisKnown = true;
          }
          continue;
        }
        const averageCost = grams > EPSILON ? costBasis / grams : 0;
        const pnl = transactionValue - averageCost * weight;
        const pnlPercent = averageCost > EPSILON ? (effectivePrice / averageCost - 1) * 100 : null;
        grams = Math.max(0, grams - weight);
        costBasis = Math.max(0, costBasis - averageCost * weight);
        realizedProfitLoss += pnl;
        if (grams <= EPSILON) { grams = 0; costBasis = 0; }
        audits.push({ transactionId:tx.id, valid:true, action:'sell', gramsDelta:-weight,
          pricePerGram:effectivePrice, statedPricePerGram:price, transactionValue,
          grossTransactionValue:grossValue, feeAmount,
          averageCostPerGram:averageCost, realizedProfitLoss:pnl,
          realizedProfitLossPercent:Number.isFinite(pnlPercent) ? pnlPercent : null,
          costBasisKnown:true });
      }
    }
    return {
      walletId:String(wallet.id), metal, grams:round(grams),
      averageBuyPricePerGram:costBasisKnown && grams > EPSILON ? round(costBasis / grams) : (costBasisKnown ? 0 : null),
      remainingCostBasis:costBasisKnown ? round(costBasis) : null,
      realizedProfitLoss:realizedProfitLossKnown ? round(realizedProfitLoss) : null,
      realizedProfitLossKnown, costBasisKnown, audits
    };
  }

  function previewSale(wallet, grams, salePricePerGram, feeAmount = 0) {
    const available = Math.max(0, finite(wallet && wallet.investmentGrams));
    const weight = finite(grams), price = finite(salePricePerGram);
    const cost = finite(wallet && wallet.investmentBuyPricePerGram);
    const fee = Number(feeAmount);
    const grossProceeds = weight * price;
    if (!(weight > 0) || !(price > 0) || !Number.isFinite(fee) || fee < 0 ||
        !Number.isFinite(grossProceeds) || fee >= grossProceeds) {
      return { valid:false, reason:'invalid-values' };
    }
    if (weight > available + EPSILON) return { valid:false, reason:'insufficient-grams', availableGrams:available };
    const netProceeds = grossProceeds - fee;
    if (!(cost > 0)) return { valid:true, grams:weight, grossProceeds:round(grossProceeds),
      feeAmount:round(fee), netProceeds:round(netProceeds), realizedProfitLoss:null,
      realizedProfitLossPercent:null, note:'Modal awal belum diisi.' };
    const pnl = netProceeds - cost * weight;
    const netPricePerGram = netProceeds / weight;
    return { valid:true, grams:weight, grossProceeds:round(grossProceeds),
      feeAmount:round(fee), netProceeds:round(netProceeds), realizedProfitLoss:round(pnl),
      realizedProfitLossPercent:round((netPricePerGram/cost-1)*100) };
  }

  function filterTransactions(transactions, options) {
    const opts = options || {};
    const walletId = opts.walletId && opts.walletId !== 'all' ? String(opts.walletId) : null;
    const type = String(opts.type || 'all').toLowerCase();
    const query = String(opts.query || '').trim().toLocaleLowerCase('id-ID');
    return (Array.isArray(transactions) ? transactions : []).filter(tx => {
      if (isExcludedTransaction(tx)) return false;
      if (walletId) {
        const assetWallet = transactionWalletId(tx);
        const cashWallet = String(tx.walletId || tx.wallet_id || '');
        const from = String(tx.fromWalletId || tx.from_wallet_id || tx.sourceWalletId || tx.source_wallet_id || '');
        const to = String(tx.toWalletId || tx.to_wallet_id || tx.destinationWalletId || tx.destination_wallet_id || '');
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
        const haystack = [tx.note,tx.description,tx.category,tx.type,tx.date,tx.amount,
          tx.walletName,tx.fromWalletName,tx.toWalletName,
          walletName(tx.walletId || tx.wallet_id),
          walletName(tx.fromWalletId || tx.from_wallet_id || tx.sourceWalletId || tx.source_wallet_id),
          walletName(tx.toWalletId || tx.to_wallet_id || tx.destinationWalletId || tx.destination_wallet_id),
          walletName(tx.investmentWalletId || tx.investment_wallet_id || tx.assetWalletId),
          asset && asset.metal,asset && asset.identity].filter(Boolean).join(' ').toLocaleLowerCase('id-ID');
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  return Object.freeze({ calculate, previewSale, filterTransactions, normalizeMetal });
});
