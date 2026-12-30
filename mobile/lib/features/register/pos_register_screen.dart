import 'package:flutter/material.dart';

import '../../core/models/pos_models.dart';
import '../../core/sync/outbox_sync_controller.dart';
import '../../core/theme/dukasync_theme.dart';

/// Offline-first tablet/phone POS checkout register with tactile 4px hardware tiles.
class PosRegisterScreen extends StatefulWidget {
  const PosRegisterScreen({
    super.key,
    required this.controller,
    required this.onReceiptIssued,
  });

  final OutboxSyncController controller;
  final VoidCallback onReceiptIssued;

  @override
  State<PosRegisterScreen> createState() => _PosRegisterScreenState();
}

class _PosRegisterScreenState extends State<PosRegisterScreen> {
  static const List<String> _tenders = <String>[
    'CASH',
    'MPESA_STK',
    'MPESA_OFFLINE_TILL',
    'DUKA_CREDIT_TAB',
  ];

  String _selectedTender = 'CASH';
  String _searchQuery = '';
  final TextEditingController _mpesaCodeController = TextEditingController();
  final TextEditingController _customerController =
      TextEditingController(text: 'Walk-In Customer');

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_consumeCustomerPrefill);
    _consumeCustomerPrefill();
  }

  @override
  void didUpdateWidget(covariant PosRegisterScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_consumeCustomerPrefill);
      widget.controller.addListener(_consumeCustomerPrefill);
      _consumeCustomerPrefill();
    }
  }

  void _consumeCustomerPrefill() {
    final String? prefill = widget.controller.prefillCustomerName;
    if (prefill != null && prefill.isNotEmpty) {
      _customerController.text = prefill;
      widget.controller.clearCustomerPrefill();
    }
  }

  @override
  void dispose() {
    widget.controller.removeListener(_consumeCustomerPrefill);
    _mpesaCodeController.dispose();
    _customerController.dispose();
    super.dispose();
  }

  List<String> _availableCategories() {
    final Set<String> dynamicCats = <String>{
      for (final PosProduct item in widget.controller.products)
        if (item.categoryCode.trim().isNotEmpty) item.categoryCode.trim().toUpperCase(),
    };
    final List<String> sorted = dynamicCats.toList()..sort();
    return <String>['ALL', ...sorted];
  }

  Future<void> _handleCompleteSale() async {
    final OfflineSaleRecord? created = await widget.controller.completeSale(
      paymentMethod: _selectedTender,
      mpesaCode: _mpesaCodeController.text,
      customerName: _customerController.text,
    );
    if (!mounted || created == null) {
      return;
    }
    _mpesaCodeController.clear();
    widget.onReceiptIssued();
  }

  List<PosProduct> _filteredProducts(List<String> availableCategories) {
    final String rawCategory = widget.controller.selectedCategory;
    final String selectedCategory =
        availableCategories.contains(rawCategory) ? rawCategory : 'ALL';
    final String needle = _searchQuery.trim().toLowerCase();
    return widget.controller.products.where((PosProduct item) {
      final bool matchesCategory =
          selectedCategory == 'ALL' || item.categoryCode.toUpperCase() == selectedCategory;
      if (!matchesCategory) {
        return false;
      }
      if (needle.isEmpty) {
        return true;
      }
      return item.name.toLowerCase().contains(needle) ||
          item.sku.toLowerCase().contains(needle) ||
          item.barcode.toLowerCase().contains(needle);
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    final List<String> availableCategories = _availableCategories();
    final String effectiveCategory =
        availableCategories.contains(widget.controller.selectedCategory)
            ? widget.controller.selectedCategory
            : 'ALL';
    final List<PosProduct> filtered = _filteredProducts(availableCategories);

    return LayoutBuilder(
      builder: (BuildContext context, BoxConstraints constraints) {
        final bool isWide = constraints.maxWidth >= 820;

        if (isWide) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Expanded(
                flex: 7,
                child: _CatalogSection(
                  tokens: tokens,
                  categories: availableCategories,
                  selectedCategory: effectiveCategory,
                  products: filtered,
                  onCategoryChanged: widget.controller.setCategory,
                  onSearchChanged: (String v) => setState(() => _searchQuery = v),
                  onAddProduct: widget.controller.addToCart,
                ),
              ),
              Container(width: 1.5, color: tokens.borderStrong),
              Expanded(
                flex: 4,
                child: _CartPanel(
                  tokens: tokens,
                  controller: widget.controller,
                  tenders: _tenders,
                  selectedTender: _selectedTender,
                  mpesaCodeController: _mpesaCodeController,
                  customerController: _customerController,
                  onTenderChanged: (String tender) =>
                      setState(() => _selectedTender = tender),
                  onCheckout: _handleCompleteSale,
                ),
              ),
            ],
          );
        }

        return Column(
          children: <Widget>[
            Expanded(
              child: _CatalogSection(
                tokens: tokens,
                categories: availableCategories,
                selectedCategory: effectiveCategory,
                products: filtered,
                onCategoryChanged: widget.controller.setCategory,
                onSearchChanged: (String v) => setState(() => _searchQuery = v),
                onAddProduct: widget.controller.addToCart,
              ),
            ),
            _MobileCartBar(
              tokens: tokens,
              controller: widget.controller,
              onOpenCartSheet: () => _showCompactCartSheet(context, tokens),
            ),
          ],
        );
      },
    );
  }

  void _showCompactCartSheet(BuildContext context, DukaSyncTokens tokens) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: tokens.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(4)),
      ),
      builder: (BuildContext sheetContext) {
        return StatefulBuilder(
          builder: (BuildContext innerContext, StateSetter setSheetState) {
            return AnimatedBuilder(
              animation: widget.controller,
              builder: (BuildContext _, Widget? __) {
                return SafeArea(
                  child: SizedBox(
                    height: MediaQuery.of(context).size.height * 0.82,
                    child: _CartPanel(
                      tokens: tokens,
                      controller: widget.controller,
                      tenders: _tenders,
                      selectedTender: _selectedTender,
                      mpesaCodeController: _mpesaCodeController,
                      customerController: _customerController,
                      onTenderChanged: (String tender) {
                        setState(() => _selectedTender = tender);
                        setSheetState(() {});
                      },
                      onCheckout: () async {
                        Navigator.of(sheetContext).pop();
                        await _handleCompleteSale();
                      },
                    ),
                  ),
                );
              },
            );
          },
        );
      },
    );
  }
}

class _CatalogSection extends StatelessWidget {
  const _CatalogSection({
    required this.tokens,
    required this.categories,
    required this.selectedCategory,
    required this.products,
    required this.onCategoryChanged,
    required this.onSearchChanged,
    required this.onAddProduct,
  });

  final DukaSyncTokens tokens;
  final List<String> categories;
  final String selectedCategory;
  final List<PosProduct> products;
  final ValueChanged<String> onCategoryChanged;
  final ValueChanged<String> onSearchChanged;
  final ValueChanged<PosProduct> onAddProduct;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
          child: TextField(
            onChanged: onSearchChanged,
            style: TextStyle(fontSize: 13, color: tokens.textPrimary),
            decoration: InputDecoration(
              hintText: 'Scan barcode or search SKU / item name...',
              hintStyle: TextStyle(fontSize: 13, color: tokens.textMuted),
              prefixIcon: Icon(Icons.qr_code_scanner, color: tokens.textSecondary),
              filled: true,
              fillColor: tokens.surfaceElevated,
              isDense: true,
              contentPadding:
                  const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(4),
                borderSide: BorderSide(color: tokens.borderStrong, width: 1.5),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(4),
                borderSide: BorderSide(color: tokens.brandPrimary, width: 2),
              ),
            ),
          ),
        ),
        SizedBox(
          height: 38,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            itemCount: categories.length,
            separatorBuilder: (_, __) => const SizedBox(width: 6),
            itemBuilder: (BuildContext context, int index) {
              final String cat = categories[index];
              final bool active = cat == selectedCategory;
              return InkWell(
                onTap: () => onCategoryChanged(cat),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: active ? tokens.brandPrimary : tokens.surface,
                    border: Border.all(color: tokens.borderStrong, width: 1.5),
                    borderRadius: BorderRadius.circular(2),
                  ),
                  child: Text(
                    cat,
                    style: DukaSyncTheme.displayLabel(
                      fontSize: 11,
                      color: active ? tokens.onBrand : tokens.textPrimary,
                    ),
                  ),
                ),
              );
            },
          ),
        ),
        const SizedBox(height: 10),
        Expanded(
          child: products.isEmpty
              ? Center(
                  child: Text(
                    'NO MATCHING SKUS IN LOCAL SQLITE CACHE',
                    style: DukaSyncTheme.monoTabular(
                      fontSize: 12,
                      color: tokens.textMuted,
                    ),
                  ),
                )
              : GridView.builder(
                  padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
                  gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                    maxCrossAxisExtent: 235,
                    mainAxisExtent: 142,
                    crossAxisSpacing: 10,
                    mainAxisSpacing: 10,
                  ),
                  itemCount: products.length,
                  itemBuilder: (BuildContext context, int index) {
                    return _SkuTile(
                      product: products[index],
                      tokens: tokens,
                      onTap: () => onAddProduct(products[index]),
                    );
                  },
                ),
        ),
      ],
    );
  }
}

class _SkuTile extends StatelessWidget {
  const _SkuTile({
    required this.product,
    required this.tokens,
    required this.onTap,
  });

  final PosProduct product;
  final DukaSyncTokens tokens;
  final VoidCallback onTap;

  Color _parseAccent() {
    final String cleaned = product.categoryAccentHex.replaceFirst('#', '');
    final int? parsed = int.tryParse(cleaned, radix: 16);
    if (parsed == null) {
      return tokens.brandPrimary;
    }
    return Color(0xFF000000 | parsed);
  }

  @override
  Widget build(BuildContext context) {
    final Color accent = _parseAccent();
    final bool lowStock = product.quantityOnHand <= product.reorderThreshold;
    final double ratio =
        (product.quantityOnHand / (product.reorderThreshold * 4 + 1))
            .clamp(0.06, 1.0);

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        child: Container(
          decoration: DukaSyncTheme.keycapDecoration(tokens),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Container(height: 4, color: accent),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: <Widget>[
                          Expanded(
                            child: Text(
                              product.sku,
                              overflow: TextOverflow.ellipsis,
                              style: DukaSyncTheme.monoTabular(
                                fontSize: 10,
                                color: tokens.textMuted,
                              ),
                            ),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 5,
                              vertical: 1,
                            ),
                            decoration: BoxDecoration(
                              color: lowStock
                                  ? tokens.offlineQueuedBg
                                  : tokens.etimsSignedBg,
                              borderRadius: BorderRadius.circular(2),
                            ),
                            child: Text(
                              'QTY ${product.quantityOnHand}',
                              style: DukaSyncTheme.monoTabular(
                                fontSize: 10,
                                fontWeight: FontWeight.w700,
                                color: lowStock
                                    ? tokens.offlineQueuedFg
                                    : tokens.etimsSignedFg,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Expanded(
                        child: Text(
                          product.name,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: tokens.textPrimary,
                          ),
                        ),
                      ),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(1),
                        child: LinearProgressIndicator(
                          value: ratio,
                          minHeight: 4,
                          backgroundColor: tokens.surfaceSubtle,
                          valueColor: AlwaysStoppedAnimation<Color>(
                            lowStock ? tokens.brandPrimary : tokens.brandSecondary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 6),
                      Row(
                        children: <Widget>[
                          Expanded(
                            child: FittedBox(
                              fit: BoxFit.scaleDown,
                              alignment: Alignment.centerLeft,
                              child: Text(
                                formatKsh(product.retailPriceKsh),
                                style: DukaSyncTheme.monoTabular(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w800,
                                  color: tokens.textPrimary,
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(width: 6),
                          Text(
                            'VAT ${product.taxRatePercent.toStringAsFixed(0)}%',
                            style: DukaSyncTheme.monoTabular(
                              fontSize: 10,
                              color: tokens.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CartPanel extends StatelessWidget {
  const _CartPanel({
    required this.tokens,
    required this.controller,
    required this.tenders,
    required this.selectedTender,
    required this.mpesaCodeController,
    required this.customerController,
    required this.onTenderChanged,
    required this.onCheckout,
  });

  final DukaSyncTokens tokens;
  final OutboxSyncController controller;
  final List<String> tenders;
  final String selectedTender;
  final TextEditingController mpesaCodeController;
  final TextEditingController customerController;
  final ValueChanged<String> onTenderChanged;
  final VoidCallback onCheckout;

  @override
  Widget build(BuildContext context) {
    final bool needsMpesaRef = selectedTender.startsWith('MPESA');

    return Container(
      color: tokens.surface,
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              Text(
                'ACTIVE TICKET (${controller.cart.length} LINES)',
                style: DukaSyncTheme.displayLabel(
                  fontSize: 12,
                  color: tokens.textPrimary,
                ),
              ),
              if (controller.cart.isNotEmpty)
                TextButton(
                  onPressed: controller.clearCart,
                  child: Text(
                    'CLEAR',
                    style: DukaSyncTheme.monoTabular(
                      fontSize: 11,
                      color: tokens.statusVoidFg,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 6),
          Expanded(
            child: controller.cart.isEmpty
                ? Center(
                    child: Text(
                      'TAP ANY HARDWARE SKU TILE TO RING UP',
                      textAlign: TextAlign.center,
                      style: DukaSyncTheme.monoTabular(
                        fontSize: 11,
                        color: tokens.textMuted,
                      ),
                    ),
                  )
                : ListView.separated(
                    itemCount: controller.cart.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 6),
                    itemBuilder: (BuildContext context, int index) {
                      final CartLine line = controller.cart[index];
                      return Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: tokens.surfaceSubtle,
                          border: Border.all(
                            color: tokens.borderSubtle,
                            width: 1,
                          ),
                          borderRadius: BorderRadius.circular(3),
                        ),
                        child: Row(
                          children: <Widget>[
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: <Widget>[
                                  Text(
                                    line.product.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: tokens.textPrimary,
                                    ),
                                  ),
                                  Text(
                                    formatKsh(line.lineTotalKsh),
                                    style: DukaSyncTheme.monoTabular(
                                      fontSize: 11,
                                      color: tokens.brandPrimary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              onPressed: () => controller.updateCartQty(
                                line.product.sku,
                                -1,
                              ),
                              icon: const Icon(Icons.remove, size: 16),
                              visualDensity: VisualDensity.compact,
                            ),
                            Text(
                              '${line.quantity}',
                              style: DukaSyncTheme.monoTabular(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: tokens.textPrimary,
                              ),
                            ),
                            IconButton(
                              onPressed: () => controller.updateCartQty(
                                line.product.sku,
                                1,
                              ),
                              icon: const Icon(Icons.add, size: 16),
                              visualDensity: VisualDensity.compact,
                            ),
                          ],
                        ),
                      );
                    },
                  ),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: customerController,
            style: TextStyle(fontSize: 12, color: tokens.textPrimary),
            decoration: InputDecoration(
              labelText: 'Customer / Contractor Name',
              labelStyle: TextStyle(fontSize: 11, color: tokens.textMuted),
              isDense: true,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(3),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: tenders.map((String tender) {
              final bool active = tender == selectedTender;
              return ChoiceChip(
                label: Text(
                  tender.replaceAll('_', ' '),
                  style: DukaSyncTheme.monoTabular(
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                    color: active ? tokens.onBrand : tokens.textPrimary,
                  ),
                ),
                selected: active,
                selectedColor: tokens.brandSecondary,
                backgroundColor: tokens.surfaceSubtle,
                side: BorderSide(color: tokens.borderStrong, width: 1),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(2),
                ),
                onSelected: (_) => onTenderChanged(tender),
              );
            }).toList(),
          ),
          if (needsMpesaRef) ...<Widget>[
            const SizedBox(height: 8),
            TextField(
              controller: mpesaCodeController,
              style: DukaSyncTheme.monoTabular(
                fontSize: 12,
                color: tokens.textPrimary,
              ),
              decoration: InputDecoration(
                hintText: 'M-Pesa Ref e.g. TI489KL2Q0',
                hintStyle: TextStyle(fontSize: 11, color: tokens.textMuted),
                isDense: true,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
            ),
          ],
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: tokens.surfaceElevated,
              border: Border.all(color: tokens.borderStrong, width: 1.5),
              borderRadius: BorderRadius.circular(3),
            ),
            child: Column(
              children: <Widget>[
                _SummaryRow(
                  label: 'NET SUBTOTAL',
                  value: formatKsh(controller.cartSubtotalNet),
                  tokens: tokens,
                ),
                _SummaryRow(
                  label: 'VAT (16%)',
                  value: formatKsh(controller.cartTotalVat),
                  tokens: tokens,
                ),
                const SizedBox(height: 4),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: <Widget>[
                    Text(
                      'TOTAL DUE',
                      style: DukaSyncTheme.displayLabel(
                        fontSize: 13,
                        color: tokens.textPrimary,
                      ),
                    ),
                    Text(
                      formatKsh(controller.cartGrandTotal),
                      style: DukaSyncTheme.monoTabular(
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                        color: tokens.brandPrimary,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          ElevatedButton(
            onPressed: controller.cart.isEmpty ? null : onCheckout,
            style: ElevatedButton.styleFrom(
              backgroundColor: tokens.brandPrimary,
              foregroundColor: tokens.onBrand,
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(4),
                side: BorderSide(color: tokens.borderStrong, width: 1.5),
              ),
            ),
            child: Text(
              controller.isOffline
                  ? 'COMPLETE OFFLINE SALE (SQLITE WAL)'
                  : 'COMPLETE SALE & SYNC eTIMS',
              style: DukaSyncTheme.displayLabel(
                fontSize: 12,
                color: tokens.onBrand,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({
    required this.label,
    required this.value,
    required this.tokens,
  });

  final String label;
  final String value;
  final DukaSyncTokens tokens;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: <Widget>[
          Text(
            label,
            style: DukaSyncTheme.monoTabular(
              fontSize: 11,
              color: tokens.textSecondary,
            ),
          ),
          Text(
            value,
            style: DukaSyncTheme.monoTabular(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: tokens.textPrimary,
            ),
          ),
        ],
      ),
    );
  }
}

class _MobileCartBar extends StatelessWidget {
  const _MobileCartBar({
    required this.tokens,
    required this.controller,
    required this.onOpenCartSheet,
  });

  final DukaSyncTokens tokens;
  final OutboxSyncController controller;
  final VoidCallback onOpenCartSheet;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: tokens.surface,
        border: Border(top: BorderSide(color: tokens.borderStrong, width: 1.5)),
      ),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  '${controller.cart.length} CART LINES',
                  style: DukaSyncTheme.monoTabular(
                    fontSize: 10,
                    color: tokens.textMuted,
                  ),
                ),
                Text(
                  formatKsh(controller.cartGrandTotal),
                  style: DukaSyncTheme.monoTabular(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: tokens.brandPrimary,
                  ),
                ),
              ],
            ),
          ),
          ElevatedButton(
            onPressed: onOpenCartSheet,
            style: ElevatedButton.styleFrom(
              backgroundColor: tokens.brandPrimary,
              foregroundColor: tokens.onBrand,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(4),
                side: BorderSide(color: tokens.borderStrong, width: 1.5),
              ),
            ),
            child: Text(
              'OPEN TICKET',
              style: DukaSyncTheme.displayLabel(
                fontSize: 11,
                color: tokens.onBrand,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
