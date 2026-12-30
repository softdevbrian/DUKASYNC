class PosProduct {
  const PosProduct({
    required this.id,
    required this.sku,
    required this.barcode,
    required this.name,
    required this.categoryCode,
    required this.categoryAccentHex,
    required this.unitOfMeasure,
    required this.taxCategory,
    required this.taxRatePercent,
    required this.retailPriceKsh,
    required this.wholesalePriceKsh,
    required this.reorderThreshold,
    required this.quantityOnHand,
    required this.inventoryVersion,
  });

  final String id;
  final String sku;
  final String barcode;
  final String name;
  final String categoryCode;
  final String categoryAccentHex;
  final String unitOfMeasure;
  final String taxCategory;
  final double taxRatePercent;
  final double retailPriceKsh;
  final double wholesalePriceKsh;
  final int reorderThreshold;
  final int quantityOnHand;
  final int inventoryVersion;

  PosProduct copyWith({int? quantityOnHand, int? inventoryVersion}) {
    return PosProduct(
      id: id,
      sku: sku,
      barcode: barcode,
      name: name,
      categoryCode: categoryCode,
      categoryAccentHex: categoryAccentHex,
      unitOfMeasure: unitOfMeasure,
      taxCategory: taxCategory,
      taxRatePercent: taxRatePercent,
      retailPriceKsh: retailPriceKsh,
      wholesalePriceKsh: wholesalePriceKsh,
      reorderThreshold: reorderThreshold,
      quantityOnHand: quantityOnHand ?? this.quantityOnHand,
      inventoryVersion: inventoryVersion ?? this.inventoryVersion,
    );
  }

  factory PosProduct.fromJson(Map<String, dynamic> json) {
    return PosProduct(
      id: json['id'].toString(),
      sku: json['sku'] as String,
      barcode: (json['barcode'] ?? '') as String,
      name: json['name'] as String,
      categoryCode: (json['category_code'] ?? 'GENERAL') as String,
      categoryAccentHex: (json['category_accent_hex'] ?? '#F59E0B') as String,
      unitOfMeasure: (json['unit_of_measure'] ?? 'PCS') as String,
      taxCategory: (json['tax_category'] ?? 'A') as String,
      taxRatePercent: (json['tax_rate_percent'] as num).toDouble(),
      retailPriceKsh: (json['retail_price_ksh'] as num).toDouble(),
      wholesalePriceKsh: (json['wholesale_price_ksh'] as num).toDouble(),
      reorderThreshold: (json['reorder_threshold'] as num?)?.toInt() ?? 10,
      quantityOnHand: (json['quantity_on_hand'] as num?)?.toInt() ?? 0,
      inventoryVersion: (json['inventory_version'] as num?)?.toInt() ?? 1,
    );
  }

  Map<String, dynamic> toMap() => {
        'id': id,
        'sku': sku,
        'barcode': barcode,
        'name': name,
        'category_code': categoryCode,
        'category_accent_hex': categoryAccentHex,
        'unit_of_measure': unitOfMeasure,
        'tax_category': taxCategory,
        'tax_rate_percent': taxRatePercent,
        'retail_price_ksh': retailPriceKsh,
        'wholesale_price_ksh': wholesalePriceKsh,
        'reorder_threshold': reorderThreshold,
        'quantity_on_hand': quantityOnHand,
        'inventory_version': inventoryVersion,
      };
}

class CartLine {
  const CartLine({required this.product, required this.quantity});

  final PosProduct product;
  final int quantity;

  double get lineTotalKsh => double.parse((product.retailPriceKsh * quantity).toStringAsFixed(2));

  double get lineNetKsh {
    if (product.taxRatePercent <= 0) return lineTotalKsh;
    return double.parse(
      (lineTotalKsh / (1 + product.taxRatePercent / 100)).toStringAsFixed(2),
    );
  }

  double get lineVatKsh => double.parse((lineTotalKsh - lineNetKsh).toStringAsFixed(2));
}

class OfflineSaleLine {
  const OfflineSaleLine({
    required this.sku,
    required this.productName,
    required this.taxCategory,
    required this.quantity,
    required this.unitPriceKsh,
    required this.lineNetKsh,
    required this.lineVatKsh,
    required this.lineTotalKsh,
    required this.expectedLocalStockBefore,
  });

  final String sku;
  final String productName;
  final String taxCategory;
  final int quantity;
  final double unitPriceKsh;
  final double lineNetKsh;
  final double lineVatKsh;
  final double lineTotalKsh;
  final int expectedLocalStockBefore;

  Map<String, dynamic> toOutboxJson() => {
        'sku': sku,
        'quantity': quantity,
        'unit_price_ksh': unitPriceKsh,
        'expected_local_stock_before': expectedLocalStockBefore,
      };

  Map<String, dynamic> toStorageJson() => {
        'sku': sku,
        'product_name': productName,
        'tax_category': taxCategory,
        'quantity': quantity,
        'unit_price_ksh': unitPriceKsh,
        'line_net_ksh': lineNetKsh,
        'line_vat_ksh': lineVatKsh,
        'line_total_ksh': lineTotalKsh,
        'expected_local_stock_before': expectedLocalStockBefore,
      };

  factory OfflineSaleLine.fromStorageJson(Map<String, dynamic> json) {
    return OfflineSaleLine(
      sku: json['sku'] as String,
      productName: (json['product_name'] ?? json['sku']) as String,
      taxCategory: (json['tax_category'] ?? 'A') as String,
      quantity: (json['quantity'] as num).toInt(),
      unitPriceKsh: (json['unit_price_ksh'] as num).toDouble(),
      lineNetKsh: (json['line_net_ksh'] as num).toDouble(),
      lineVatKsh: (json['line_vat_ksh'] as num).toDouble(),
      lineTotalKsh: (json['line_total_ksh'] as num).toDouble(),
      expectedLocalStockBefore: (json['expected_local_stock_before'] as num?)?.toInt() ?? 0,
    );
  }
}

class OfflineSaleRecord {
  const OfflineSaleRecord({
    required this.clientTxId,
    required this.provisionalReceiptNo,
    required this.branchCode,
    required this.terminalCode,
    required this.cashierName,
    required this.customerName,
    required this.paymentMethod,
    required this.mpesaReceiptCode,
    required this.subtotalNetKsh,
    required this.totalVatKsh,
    required this.grandTotalKsh,
    required this.etimsStatus,
    required this.etimsCuSerial,
    required this.etimsCuInvoiceNo,
    required this.etimsSignatureHash,
    required this.etimsQrPayload,
    required this.clientCreatedAt,
    required this.isSynced,
    required this.items,
  });

  final String clientTxId;
  final String provisionalReceiptNo;
  final String branchCode;
  final String terminalCode;
  final String cashierName;
  final String customerName;
  final String paymentMethod;
  final String mpesaReceiptCode;
  final double subtotalNetKsh;
  final double totalVatKsh;
  final double grandTotalKsh;
  final String etimsStatus;
  final String etimsCuSerial;
  final String etimsCuInvoiceNo;
  final String etimsSignatureHash;
  final String etimsQrPayload;
  final String clientCreatedAt;
  final bool isSynced;
  final List<OfflineSaleLine> items;

  Map<String, dynamic> toOutboxPayload() => {
        'client_tx_id': clientTxId,
        'provisional_receipt_no': provisionalReceiptNo,
        'cashier_name': cashierName,
        'customer_name': customerName,
        'payment_method': paymentMethod,
        'mpesa_receipt_code': mpesaReceiptCode,
        'amount_tendered_ksh': grandTotalKsh,
        'sync_origin': 'OFFLINE_OUTBOX_SYNC',
        'client_created_at': clientCreatedAt,
        'items': items.map((e) => e.toOutboxJson()).toList(),
      };

  Map<String, dynamic> toStorageJson() => {
        'client_tx_id': clientTxId,
        'provisional_receipt_no': provisionalReceiptNo,
        'branch_code': branchCode,
        'terminal_code': terminalCode,
        'cashier_name': cashierName,
        'customer_name': customerName,
        'payment_method': paymentMethod,
        'mpesa_receipt_code': mpesaReceiptCode,
        'subtotal_net_ksh': subtotalNetKsh,
        'total_vat_ksh': totalVatKsh,
        'grand_total_ksh': grandTotalKsh,
        'etims_status': etimsStatus,
        'etims_cu_serial': etimsCuSerial,
        'etims_cu_invoice_no': etimsCuInvoiceNo,
        'etims_signature_hash': etimsSignatureHash,
        'etims_qr_payload': etimsQrPayload,
        'client_created_at': clientCreatedAt,
        'is_synced': isSynced ? 1 : 0,
        'items': items.map((e) => e.toStorageJson()).toList(),
      };

  factory OfflineSaleRecord.fromApiJson(Map<String, dynamic> json) {
    double toDouble(dynamic v) {
      if (v is num) return v.toDouble();
      if (v is String) return double.tryParse(v) ?? 0.0;
      return 0.0;
    }

    final rawItems = (json['items'] as List<dynamic>? ?? []);
    return OfflineSaleRecord(
      clientTxId: (json['client_tx_id'] ?? '') as String,
      provisionalReceiptNo: (json['provisional_receipt_no'] ?? '') as String,
      branchCode: (json['branch_code'] ?? '') as String,
      terminalCode: (json['terminal_code'] ?? '') as String,
      cashierName: (json['cashier_name'] ?? 'Counter Cashier') as String,
      customerName: (json['customer_name'] ?? 'Walk-In Customer') as String,
      paymentMethod: (json['payment_method'] ?? 'CASH') as String,
      mpesaReceiptCode: (json['mpesa_receipt_code'] ?? '') as String,
      subtotalNetKsh: toDouble(json['subtotal_net_ksh']),
      totalVatKsh: toDouble(json['total_vat_ksh']),
      grandTotalKsh: toDouble(json['grand_total_ksh']),
      etimsStatus: (json['etims_status'] ?? 'ETIMS_SIGNED') as String,
      etimsCuSerial: (json['etims_cu_serial'] ?? '') as String,
      etimsCuInvoiceNo: (json['etims_cu_invoice_no'] ?? '') as String,
      etimsSignatureHash: (json['etims_signature_hash'] ?? '') as String,
      etimsQrPayload: (json['etims_qr_payload'] ?? '') as String,
      clientCreatedAt: (json['client_created_at'] ?? json['synced_at'] ?? '') as String,
      isSynced: true,
      items: rawItems.map((e) {
        final Map<String, dynamic> m = Map<String, dynamic>.from(e as Map);
        return OfflineSaleLine(
          sku: (m['sku_snapshot'] ?? m['sku'] ?? '') as String,
          productName: (m['product_name_snapshot'] ?? m['product_name'] ?? m['sku_snapshot'] ?? '') as String,
          taxCategory: (m['tax_category_snapshot'] ?? m['tax_category'] ?? 'A') as String,
          quantity: (m['quantity'] as num?)?.toInt() ?? 1,
          unitPriceKsh: toDouble(m['unit_price_ksh']),
          lineNetKsh: toDouble(m['line_net_ksh']),
          lineVatKsh: toDouble(m['line_vat_ksh']),
          lineTotalKsh: toDouble(m['line_total_ksh']),
          expectedLocalStockBefore: 0,
        );
      }).toList(),
    );
  }

  factory OfflineSaleRecord.fromStorageJson(Map<String, dynamic> json) {
    final rawItems = (json['items'] as List<dynamic>? ?? []);
    return OfflineSaleRecord(
      clientTxId: json['client_tx_id'] as String,
      provisionalReceiptNo: json['provisional_receipt_no'] as String,
      branchCode: json['branch_code'] as String,
      terminalCode: json['terminal_code'] as String,
      cashierName: (json['cashier_name'] ?? 'Counter Cashier') as String,
      customerName: (json['customer_name'] ?? 'Walk-In Customer') as String,
      paymentMethod: (json['payment_method'] ?? 'CASH') as String,
      mpesaReceiptCode: (json['mpesa_receipt_code'] ?? '') as String,
      subtotalNetKsh: (json['subtotal_net_ksh'] as num).toDouble(),
      totalVatKsh: (json['total_vat_ksh'] as num).toDouble(),
      grandTotalKsh: (json['grand_total_ksh'] as num).toDouble(),
      etimsStatus: (json['etims_status'] ?? 'OFFLINE_QUEUED') as String,
      etimsCuSerial: (json['etims_cu_serial'] ?? '') as String,
      etimsCuInvoiceNo: (json['etims_cu_invoice_no'] ?? '') as String,
      etimsSignatureHash: (json['etims_signature_hash'] ?? '') as String,
      etimsQrPayload: (json['etims_qr_payload'] ?? '') as String,
      clientCreatedAt: json['client_created_at'] as String,
      isSynced: (json['is_synced'] == 1 || json['is_synced'] == true),
      items: rawItems
          .map((e) => OfflineSaleLine.fromStorageJson(Map<String, dynamic>.from(e as Map)))
          .toList(),
    );
  }
}

class VanRouteStop {
  const VanRouteStop({
    required this.stopCode,
    required this.dukaName,
    required this.town,
    required this.status,
    required this.orderSummary,
    required this.amountKsh,
    required this.paymentMode,
  });

  final String stopCode;
  final String dukaName;
  final String town;
  final String status; // PENDING | DELIVERED_OFFLINE | SYNCED | RETURN_LOGGED
  final String orderSummary;
  final double amountKsh;
  final String paymentMode;

  VanRouteStop copyWith({String? status, String? orderSummary, double? amountKsh}) {
    return VanRouteStop(
      stopCode: stopCode,
      dukaName: dukaName,
      town: town,
      status: status ?? this.status,
      orderSummary: orderSummary ?? this.orderSummary,
      amountKsh: amountKsh ?? this.amountKsh,
      paymentMode: paymentMode,
    );
  }
}

class ConflictIncidentModel {
  const ConflictIncidentModel({
    required this.incidentCode,
    required this.sku,
    required this.oversoldUnits,
    required this.status,
  });

  final String incidentCode;
  final String sku;
  final int oversoldUnits;
  final String status;
}

String formatKsh(double amount) {
  final fixed = amount.toStringAsFixed(2);
  final parts = fixed.split('.');
  final intPart = parts[0];
  final buffer = StringBuffer();
  for (var i = 0; i < intPart.length; i++) {
    final posFromRight = intPart.length - i;
    if (i > 0 && posFromRight % 3 == 0 && intPart[i - 1] != '-') {
      buffer.write(',');
    }
    buffer.write(intPart[i]);
  }
  return 'KSh ${buffer.toString()}.${parts[1]}';
}
