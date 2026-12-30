import 'package:flutter/material.dart';

import '../../core/models/pos_models.dart';
import '../../core/sync/outbox_sync_controller.dart';
import '../../core/theme/dukasync_theme.dart';

/// Field van-sales manifest screen linked to the active van branch and POS register.
class VanRouteScreen extends StatelessWidget {
  const VanRouteScreen({
    super.key,
    required this.controller,
    this.onRingUpStop,
  });

  final OutboxSyncController controller;
  final ValueChanged<VanRouteStop>? onRingUpStop;

  @override
  Widget build(BuildContext context) {
    final DukaSyncTokens tokens = context.dukaTokens;
    final List<VanRouteStop> stops = controller.vanStops;
    final String orgLabel = controller.organization?.name ?? 'Main Depot';
    final String vanLabel = controller.activeBranchSummary?.code ?? controller.branchCode;
    final double deliveredCash = stops
        .where((VanRouteStop s) =>
            s.status == 'DELIVERED' || s.status == 'DELIVERED_OFFLINE')
        .fold<double>(0.0, (double sum, VanRouteStop s) => sum + s.amountKsh);
    final int remainingStops =
        stops.where((VanRouteStop s) => s.status == 'PENDING').length;

    return ListView(
      padding: const EdgeInsets.all(14),
      children: <Widget>[
        Container(
          padding: const EdgeInsets.all(14),
          decoration: DukaSyncTheme.keycapDecoration(tokens),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: <Widget>[
                  Expanded(
                    child: Text(
                      'FIELD VAN MANIFEST: $vanLabel',
                      overflow: TextOverflow.ellipsis,
                      style: DukaSyncTheme.displayLabel(
                        fontSize: 13,
                        color: tokens.textPrimary,
                      ),
                    ),
                  ),
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: tokens.brandSecondarySoft,
                      border: Border.all(
                        color: tokens.brandSecondary,
                        width: 1,
                      ),
                      borderRadius: BorderRadius.circular(2),
                    ),
                    child: Text(
                      '$remainingStops STOPS LEFT',
                      style: DukaSyncTheme.monoTabular(
                        fontSize: 10,
                        fontWeight: FontWeight.w700,
                        color: tokens.brandSecondary,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                'CORRIDOR: $orgLabel -> Kiambu -> Ruaka -> Gatundu South',
                style: TextStyle(fontSize: 12, color: tokens.textSecondary),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 12,
                runSpacing: 8,
                children: <Widget>[
                  _VanMetricPill(
                    label: 'DELIVERED COLLECTION',
                    value: formatKsh(deliveredCash),
                    tokens: tokens,
                  ),
                  _VanMetricPill(
                    label: 'OFFLINE OUTBOX',
                    value: '${controller.pendingOutbox.length} QUEUED',
                    tokens: tokens,
                  ),
                  _VanMetricPill(
                    label: 'BRANCH MODE',
                    value: controller.branchCode,
                    tokens: tokens,
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        ...stops.map((VanRouteStop stop) {
          final bool delivered = stop.status == 'DELIVERED' ||
              stop.status == 'DELIVERED_OFFLINE';
          final bool returned = stop.status == 'RETURN_LOGGED';
          final Color badgeFg = delivered
              ? tokens.etimsSignedFg
              : returned
                  ? tokens.statusVoidFg
                  : tokens.offlineQueuedFg;
          final Color badgeBg = delivered
              ? tokens.etimsSignedBg
              : returned
                  ? tokens.statusVoidBg
                  : tokens.offlineQueuedBg;

          return Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Container(
              padding: const EdgeInsets.all(14),
              decoration: DukaSyncTheme.keycapDecoration(tokens),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: <Widget>[
                      Expanded(
                        child: Text(
                          '${stop.stopCode}  •  ${stop.dukaName}',
                          style: DukaSyncTheme.displayLabel(
                            fontSize: 12,
                            color: tokens.textPrimary,
                          ),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 7,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: badgeBg,
                          border: Border.all(color: badgeFg, width: 1),
                          borderRadius: BorderRadius.circular(2),
                        ),
                        child: Text(
                          stop.status,
                          style: DukaSyncTheme.monoTabular(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            color: badgeFg,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'TOWN: ${stop.town}  •  TENDER: ${stop.paymentMode}',
                    style: DukaSyncTheme.monoTabular(
                      fontSize: 11,
                      color: tokens.textMuted,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    stop.orderSummary,
                    style: TextStyle(fontSize: 13, color: tokens.textPrimary),
                  ),
                  const SizedBox(height: 10),
                  SizedBox(
                    width: double.infinity,
                    child: Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      runSpacing: 8,
                      children: <Widget>[
                        Text(
                          formatKsh(stop.amountKsh),
                          style: DukaSyncTheme.monoTabular(
                            fontSize: 15,
                            fontWeight: FontWeight.w800,
                            color: tokens.brandPrimary,
                          ),
                        ),
                        if (stop.status == 'PENDING')
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            children: <Widget>[
                              if (onRingUpStop != null)
                                ElevatedButton(
                                  onPressed: () => onRingUpStop!(stop),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: tokens.brandPrimary,
                                    foregroundColor: tokens.onBrand,
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 12,
                                      vertical: 8,
                                    ),
                                    visualDensity: VisualDensity.compact,
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(2),
                                    ),
                                  ),
                                  child: Text(
                                    'RING UP',
                                    style: DukaSyncTheme.monoTabular(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                      color: tokens.onBrand,
                                    ),
                                  ),
                                ),
                              OutlinedButton(
                                onPressed: () => controller.completeVanStop(
                                  stop.stopCode,
                                  logDamageReturn: true,
                                ),
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: tokens.statusVoidFg,
                                  side: BorderSide(
                                    color: tokens.statusVoidFg,
                                    width: 1,
                                  ),
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 8,
                                  ),
                                  visualDensity: VisualDensity.compact,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(2),
                                  ),
                                ),
                                child: Text(
                                  'LOG RETURN',
                                  style: DukaSyncTheme.monoTabular(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w700,
                                    color: tokens.statusVoidFg,
                                  ),
                                ),
                              ),
                              ElevatedButton(
                                onPressed: () =>
                                    controller.completeVanStop(stop.stopCode),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: tokens.brandSecondary,
                                  foregroundColor: tokens.onBrand,
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 12,
                                    vertical: 8,
                                  ),
                                  visualDensity: VisualDensity.compact,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(2),
                                  ),
                                ),
                                child: Text(
                                  'CONFIRM DROP',
                                  style: DukaSyncTheme.monoTabular(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w700,
                                    color: tokens.onBrand,
                                  ),
                                ),
                              ),
                            ],
                          ),
                      ],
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

class _VanMetricPill extends StatelessWidget {
  const _VanMetricPill({
    required this.label,
    required this.value,
    required this.tokens,
  });

  final String label;
  final String value;
  final DukaSyncTokens tokens;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: tokens.surfaceElevated,
        border: Border.all(color: tokens.borderSubtle, width: 1),
        borderRadius: BorderRadius.circular(2),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            label,
            style: DukaSyncTheme.monoTabular(
              fontSize: 9,
              color: tokens.textMuted,
            ),
          ),
          Text(
            value,
            style: DukaSyncTheme.monoTabular(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: tokens.textPrimary,
            ),
          ),
        ],
      ),
    );
  }
}
