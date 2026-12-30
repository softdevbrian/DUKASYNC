import 'package:flutter/material.dart';

import '../../core/models/pos_models.dart';
import '../../core/theme/dukasync_theme.dart';

/// Paints a 6px serrated thermal-printer edge at the top or bottom of a ticket.
class ZigzagReceiptEdgePainter extends CustomPainter {
  const ZigzagReceiptEdgePainter({
    required this.fillColor,
    required this.strokeColor,
    this.isBottom = false,
  });

  final Color fillColor;
  final Color strokeColor;
  final bool isBottom;

  @override
  void paint(Canvas canvas, Size size) {
    const double toothWidth = 10.0;
    const double toothHeight = 6.0;
    final int teethCount = (size.width / toothWidth).ceil();

    final Path fillPath = Path();
    final Path strokePath = Path();

    if (!isBottom) {
      fillPath.moveTo(0, size.height);
      fillPath.lineTo(0, toothHeight);
      strokePath.moveTo(0, toothHeight);
      for (int i = 0; i < teethCount; i++) {
        final double startX = i * toothWidth;
        final double midX = (startX + toothWidth / 2).clamp(0, size.width);
        final double endX = (startX + toothWidth).clamp(0, size.width);
        fillPath.lineTo(midX, 0);
        fillPath.lineTo(endX, toothHeight);
        strokePath.lineTo(midX, 0);
        strokePath.lineTo(endX, toothHeight);
      }
      fillPath.lineTo(size.width, size.height);
      fillPath.close();
    } else {
      fillPath.moveTo(0, 0);
      fillPath.lineTo(0, size.height - toothHeight);
      strokePath.moveTo(0, size.height - toothHeight);
      for (int i = 0; i < teethCount; i++) {
        final double startX = i * toothWidth;
        final double midX = (startX + toothWidth / 2).clamp(0, size.width);
        final double endX = (startX + toothWidth).clamp(0, size.width);
        fillPath.lineTo(midX, size.height);
        fillPath.lineTo(endX, size.height - toothHeight);
        strokePath.lineTo(midX, size.height);
        strokePath.lineTo(endX, size.height - toothHeight);
      }
      fillPath.lineTo(size.width, 0);
      fillPath.close();
    }

    final Paint fillPaint = Paint()
      ..color = fillColor
      ..style = PaintingStyle.fill;
    final Paint strokePaint = Paint()
      ..color = strokeColor
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;

    canvas.drawPath(fillPath, fillPaint);
    canvas.drawPath(strokePath, strokePaint);
  }

  @override
  bool shouldRepaint(covariant ZigzagReceiptEdgePainter oldDelegate) {
    return oldDelegate.fillColor != fillColor ||
        oldDelegate.strokeColor != strokeColor ||
        oldDelegate.isBottom != isBottom;
  }
}

/// Renders a deterministic 21x21 QR matrix from an eTIMS payload or receipt hash.
class DeterministicQrPainter extends CustomPainter {
  const DeterministicQrPainter({
    required this.payload,
    required this.inkColor,
  });

  final String payload;
  final Color inkColor;

  static const int _gridSize = 21;

  bool _isFinderCell(int row, int col) {
    final bool topLeft = row < 7 && col < 7;
    final bool topRight = row < 7 && col >= _gridSize - 7;
    final bool bottomLeft = row >= _gridSize - 7 && col < 7;
    if (!topLeft && !topRight && !bottomLeft) {
      return false;
    }
    final int r = row >= _gridSize - 7 ? row - (_gridSize - 7) : row;
    final int c = col >= _gridSize - 7 ? col - (_gridSize - 7) : col;
    if (r == 0 || r == 6 || c == 0 || c == 6) {
      return true;
    }
    return r >= 2 && r <= 4 && c >= 2 && c <= 4;
  }

  bool _isInsideFinderZone(int row, int col) {
    return (row < 8 && col < 8) ||
        (row < 8 && col >= _gridSize - 8) ||
        (row >= _gridSize - 8 && col < 8);
  }

  @override
  void paint(Canvas canvas, Size size) {
    final double cell = size.width / _gridSize;
    final Paint paint = Paint()
      ..color = inkColor
      ..style = PaintingStyle.fill;

    int seed = 2166136261;
    for (int i = 0; i < payload.length; i++) {
      seed ^= payload.codeUnitAt(i);
      seed = (seed * 16777619) & 0x7fffffff;
    }

    for (int row = 0; row < _gridSize; row++) {
      for (int col = 0; col < _gridSize; col++) {
        bool filled;
        if (_isInsideFinderZone(row, col)) {
          filled = _isFinderCell(row, col);
        } else {
          final int mix = (seed ^ ((row * 31 + col * 17) * 2654435761)) & 0xff;
          filled = (mix % 5) < 2;
        }
        if (filled) {
          canvas.drawRect(
            Rect.fromLTWH(col * cell, row * cell, cell, cell),
            paint,
          );
        }
      }
    }
  }

  @override
  bool shouldRepaint(covariant DeterministicQrPainter oldDelegate) {
    return oldDelegate.payload != payload || oldDelegate.inkColor != inkColor;
  }
}

String _formatReceiptTimestamp(String iso) {
  final DateTime? parsed = DateTime.tryParse(iso)?.toLocal();
  if (parsed == null) return iso;
  const List<String> weekdays = <String>['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const List<String> months = <String>[
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  final String wk = weekdays[parsed.weekday - 1];
  final String day = parsed.day.toString().padLeft(2, '0');
  final String mon = months[parsed.month - 1];
  final int h24 = parsed.hour;
  final String period = h24 >= 12 ? 'PM' : 'AM';
  final int h12 = h24 % 12 == 0 ? 12 : h24 % 12;
  final String min = parsed.minute.toString().padLeft(2, '0');
  return '$wk, $day $mon ${parsed.year} • $h12:$min $period';
}

/// 80mm thermal POS receipt sheet supporting offline provisional and eTIMS signed states.
class ThermalReceiptSheet extends StatelessWidget {
  const ThermalReceiptSheet({
    super.key,
    required this.receipt,
    this.organizationName = 'DUKASYNC POS',
    this.branchName = '',
    this.kraPin = '',
    this.mpesaTillNumber = '',
  });

  final OfflineSaleRecord receipt;
  final String organizationName;
  final String branchName;
  final String kraPin;
  final String mpesaTillNumber;

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    final bool isSigned = receipt.etimsStatus == 'ETIMS_SIGNED';
    final Color statusFg =
        isSigned ? tokens.etimsSignedFg : tokens.offlineQueuedFg;
    final Color statusBg =
        isSigned ? tokens.etimsSignedBg : tokens.offlineQueuedBg;

    final double taxable16Net = receipt.items
        .where((OfflineSaleLine i) => i.taxCategory == 'A')
        .fold<double>(0.0, (double s, OfflineSaleLine i) => s + i.lineNetKsh);
    final double exemptNet = receipt.items
        .where((OfflineSaleLine i) => i.taxCategory != 'A')
        .fold<double>(0.0, (double s, OfflineSaleLine i) => s + i.lineNetKsh);

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            SizedBox(
              height: 8,
              child: CustomPaint(
                painter: ZigzagReceiptEdgePainter(
                  fillColor: tokens.surfaceReceipt,
                  strokeColor: tokens.borderStrong,
                ),
              ),
            ),
            Container(
              decoration: BoxDecoration(
                color: tokens.surfaceReceipt,
                border: Border.symmetric(
                  vertical: BorderSide(color: tokens.borderStrong, width: 1.5),
                ),
                boxShadow: <BoxShadow>[
                  BoxShadow(
                    color: tokens.shadowHard,
                    offset: const Offset(4, 4),
                    blurRadius: 0,
                  ),
                ],
              ),
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(
                              (branchName.isNotEmpty ? branchName : organizationName)
                                  .toUpperCase(),
                              overflow: TextOverflow.ellipsis,
                              style: DukaSyncTheme.displayLabel(
                                fontSize: 12,
                                color: tokens.textPrimary,
                              ),
                            ),
                            if (branchName.isNotEmpty &&
                                organizationName.isNotEmpty &&
                                branchName.toLowerCase() !=
                                    organizationName.toLowerCase())
                              Text(
                                organizationName.toUpperCase(),
                                overflow: TextOverflow.ellipsis,
                                style: DukaSyncTheme.monoTabular(
                                  fontSize: 9,
                                  color: tokens.textMuted,
                                ),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 7,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: statusBg,
                          border: Border.all(color: statusFg, width: 1),
                          borderRadius: BorderRadius.circular(2),
                        ),
                        child: Text(
                          isSigned ? 'KRA eTIMS SIGNED' : 'PROVISIONAL OFFLINE',
                          style: DukaSyncTheme.monoTabular(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            color: statusFg,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'PIN: ${kraPin.isNotEmpty ? kraPin : 'P051900202K'}'
                    '${mpesaTillNumber.isNotEmpty ? '  •  TILL: $mpesaTillNumber' : ''}'
                    '  •  BRANCH: ${receipt.branchCode}  •  POS: ${receipt.terminalCode}',
                    style: DukaSyncTheme.monoTabular(
                      fontSize: 11,
                      color: tokens.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'RCPT: ${receipt.provisionalReceiptNo}  •  CASHIER: ${receipt.cashierName}',
                    style: DukaSyncTheme.monoTabular(
                      fontSize: 11,
                      color: tokens.textSecondary,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'DATE: ${_formatReceiptTimestamp(receipt.clientCreatedAt)}',
                    style: DukaSyncTheme.monoTabular(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: tokens.textPrimary,
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    child: Divider(
                      color: tokens.borderSubtle,
                      height: 1,
                      thickness: 1,
                    ),
                  ),
                  Row(
                    children: <Widget>[
                      Expanded(
                        flex: 5,
                        child: Text(
                          'ITEM / SKU',
                          style: DukaSyncTheme.monoTabular(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            color: tokens.textMuted,
                          ),
                        ),
                      ),
                      Expanded(
                        flex: 2,
                        child: Text(
                          'QTY',
                          textAlign: TextAlign.right,
                          style: DukaSyncTheme.monoTabular(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            color: tokens.textMuted,
                          ),
                        ),
                      ),
                      Expanded(
                        flex: 3,
                        child: Text(
                          'TOTAL',
                          textAlign: TextAlign.right,
                          style: DukaSyncTheme.monoTabular(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            color: tokens.textMuted,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  ...receipt.items.map((OfflineSaleLine item) {
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Expanded(
                            flex: 5,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: <Widget>[
                                Text(
                                  item.productName,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: tokens.textPrimary,
                                  ),
                                ),
                                Text(
                                  '${item.sku} @ ${formatKsh(item.unitPriceKsh)} (${item.taxCategory})',
                                  style: DukaSyncTheme.monoTabular(
                                    fontSize: 10,
                                    color: tokens.textMuted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Expanded(
                            flex: 2,
                            child: Text(
                              'x${item.quantity}',
                              textAlign: TextAlign.right,
                              style: DukaSyncTheme.monoTabular(
                                fontSize: 12,
                                color: tokens.textPrimary,
                              ),
                            ),
                          ),
                          Expanded(
                            flex: 3,
                            child: Text(
                              formatKsh(item.lineTotalKsh),
                              textAlign: TextAlign.right,
                              style: DukaSyncTheme.monoTabular(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: tokens.textPrimary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    );
                  }),
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Divider(
                      color: tokens.borderSubtle,
                      height: 1,
                      thickness: 1,
                    ),
                  ),
                  _ReceiptAmountRow(
                    label: 'TAXABLE NET (VAT 16% / A)',
                    amount: formatKsh(taxable16Net),
                  ),
                  if (exemptNet > 0)
                    _ReceiptAmountRow(
                      label: 'EXEMPT / ZERO-RATED NET',
                      amount: formatKsh(exemptNet),
                    ),
                  _ReceiptAmountRow(
                    label: 'TOTAL VAT (16%)',
                    amount: formatKsh(receipt.totalVatKsh),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: <Widget>[
                      Text(
                        'GRAND TOTAL',
                        style: DukaSyncTheme.displayLabel(
                          fontSize: 14,
                          color: tokens.textPrimary,
                        ),
                      ),
                      Text(
                        formatKsh(receipt.grandTotalKsh),
                        style: DukaSyncTheme.monoTabular(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: tokens.brandPrimary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'TENDER: ${receipt.paymentMethod}'
                    '${receipt.mpesaReceiptCode.isNotEmpty ? ' • REF: ${receipt.mpesaReceiptCode}' : ''}'
                    ' • CUSTOMER: ${receipt.customerName}',
                    style: DukaSyncTheme.monoTabular(
                      fontSize: 10,
                      color: tokens.textSecondary,
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 10),
                    child: Divider(
                      color: tokens.borderSubtle,
                      height: 1,
                      thickness: 1,
                    ),
                  ),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: <Widget>[
                      Container(
                        width: 78,
                        height: 78,
                        padding: const EdgeInsets.all(5),
                        decoration: BoxDecoration(
                          color: tokens.surface,
                          border: Border.all(
                            color: tokens.borderStrong,
                            width: 1,
                          ),
                        ),
                        child: CustomPaint(
                          painter: DeterministicQrPainter(
                            payload: receipt.etimsQrPayload.isNotEmpty
                                ? receipt.etimsQrPayload
                                : 'OFFLINE:${receipt.clientTxId}',
                            inkColor: tokens.textPrimary,
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Text(
                              isSigned
                                  ? 'KRA eTIMS OSCU VERIFIED'
                                  : 'AWAITING eTIMS SIGNATURE',
                              style: DukaSyncTheme.displayLabel(
                                fontSize: 11,
                                color: statusFg,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'CU S/N: ${receipt.etimsCuSerial.isEmpty ? 'PENDING SYNC' : receipt.etimsCuSerial}',
                              style: DukaSyncTheme.monoTabular(
                                fontSize: 10,
                                color: tokens.textSecondary,
                              ),
                            ),
                            Text(
                              'CU INV: ${receipt.etimsCuInvoiceNo.isEmpty ? 'QUEUED' : receipt.etimsCuInvoiceNo}',
                              style: DukaSyncTheme.monoTabular(
                                fontSize: 10,
                                color: tokens.textSecondary,
                              ),
                            ),
                            Text(
                              'SIG: ${receipt.etimsSignatureHash.isEmpty ? 'LOCAL-WAL-COMMIT' : receipt.etimsSignatureHash}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: DukaSyncTheme.monoTabular(
                                fontSize: 10,
                                color: tokens.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            SizedBox(
              height: 8,
              child: CustomPaint(
                painter: ZigzagReceiptEdgePainter(
                  fillColor: tokens.surfaceReceipt,
                  strokeColor: tokens.borderStrong,
                  isBottom: true,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ReceiptAmountRow extends StatelessWidget {
  const _ReceiptAmountRow({
    required this.label,
    required this.amount,
  });

  final String label;
  final String amount;

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    return Padding(
      padding: const EdgeInsets.only(bottom: 3),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Text(
              label,
              overflow: TextOverflow.ellipsis,
              style: DukaSyncTheme.monoTabular(
                fontSize: 11,
                color: tokens.textSecondary,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Text(
            amount,
            style: DukaSyncTheme.monoTabular(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: tokens.textPrimary,
            ),
          ),
        ],
      ),
    );
  }
}
