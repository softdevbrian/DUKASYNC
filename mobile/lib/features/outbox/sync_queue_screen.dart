import 'package:flutter/material.dart';

import '../../core/models/pos_models.dart';
import '../../core/sync/outbox_sync_controller.dart';
import '../../core/theme/dukasync_theme.dart';

/// SQLite Write-Ahead Outbox queue inspector and idempotent Django batch replay screen.
class SyncQueueScreen extends StatelessWidget {
  const SyncQueueScreen({
    super.key,
    required this.controller,
  });

  final OutboxSyncController controller;

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    final List<OfflineSaleRecord> pending = controller.pendingOutbox;

    return ListView(
      padding: const EdgeInsets.all(14),
      children: <Widget>[
        Container(
          padding: const EdgeInsets.all(14),
          decoration: DukaSyncTheme.keycapDecoration(tokens),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                'SQLITE WRITE-AHEAD OUTBOX',
                style: DukaSyncTheme.displayLabel(
                  fontSize: 13,
                  color: tokens.textPrimary,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                'PENDING TRANSACTIONS: ${pending.length}  •  BATCH PAYLOAD: ${controller.outboxPayloadBytes} BYTES',
                style: DukaSyncTheme.monoTabular(
                  fontSize: 12,
                  color: tokens.textSecondary,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                controller.lastStatusMessage,
                style: TextStyle(fontSize: 12, color: tokens.textMuted),
              ),
              const SizedBox(height: 12),
              ElevatedButton.icon(
                onPressed: controller.isSyncing || pending.isEmpty
                    ? null
                    : controller.flushOutboxToServer,
                icon: controller.isSyncing
                    ? SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: tokens.onBrand,
                        ),
                      )
                    : const Icon(Icons.cloud_upload_outlined, size: 18),
                style: ElevatedButton.styleFrom(
                  backgroundColor: tokens.brandPrimary,
                  foregroundColor: tokens.onBrand,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(4),
                    side: BorderSide(color: tokens.borderStrong, width: 1.5),
                  ),
                ),
                label: Text(
                  controller.isOffline
                      ? 'OUTBOX HELD (KILL-SWITCH OFFLINE)'
                      : 'FLUSH OUTBOX TO DJANGO SERVER',
                  style: DukaSyncTheme.displayLabel(
                    fontSize: 11,
                    color: tokens.onBrand,
                  ),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (pending.isEmpty)
          Container(
            padding: const EdgeInsets.all(20),
            decoration: DukaSyncTheme.keycapDecoration(tokens),
            child: Text(
              'ALL LOCAL RECEIPTS COMMITTED & SYNCED. SWITCH KILL-SWITCH TO OFFLINE AND RING UP A SALE TO QUEUE A NEW UUIDV7 RECORD.',
              style: DukaSyncTheme.monoTabular(
                fontSize: 12,
                color: tokens.etimsSignedFg,
              ),
            ),
          )
        else
          ...pending.map((OfflineSaleRecord item) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: DukaSyncTheme.keycapDecoration(tokens),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: <Widget>[
                        Text(
                          item.provisionalReceiptNo,
                          style: DukaSyncTheme.monoTabular(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: tokens.textPrimary,
                          ),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 7,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: tokens.offlineQueuedBg,
                            border: Border.all(
                              color: tokens.offlineQueuedFg,
                              width: 1,
                            ),
                            borderRadius: BorderRadius.circular(2),
                          ),
                          child: Text(
                            item.etimsStatus,
                            style: DukaSyncTheme.monoTabular(
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                              color: tokens.offlineQueuedFg,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'UUIDv7: ${item.clientTxId}',
                      style: DukaSyncTheme.monoTabular(
                        fontSize: 10,
                        color: tokens.textMuted,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'BRANCH: ${item.branchCode}  •  ITEMS: ${item.items.length}  •  TOTAL: ${formatKsh(item.grandTotalKsh)}',
                      style: DukaSyncTheme.monoTabular(
                        fontSize: 11,
                        color: tokens.textSecondary,
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }
}
