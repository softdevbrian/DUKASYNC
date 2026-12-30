import 'dart:convert';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import '../models/pos_models.dart';

/// Multi-tenant local SQLite store with headless VM in-memory fallback.
class LocalPosStore {
  LocalPosStore._();
  static final LocalPosStore instance = LocalPosStore._();

  Database? _db;
  final Map<String, List<PosProduct>> _memoryCatalog = <String, List<PosProduct>>{};
  final Map<String, List<OfflineSaleRecord>> _memorySales =
      <String, List<OfflineSaleRecord>>{};

  Future<Database?> _openDb() async {
    if (_db != null) return _db;
    try {
      final dbDir = await getDatabasesPath();
      final dbPath = p.join(dbDir, 'dukasync_mobile_pos_v2.db');
      _db = await openDatabase(
        dbPath,
        version: 2,
        onCreate: (db, version) async {
          await db.execute('''
            CREATE TABLE catalog_skus (
              organization_id TEXT NOT NULL,
              branch_code TEXT NOT NULL,
              sku TEXT NOT NULL,
              payload_json TEXT NOT NULL,
              PRIMARY KEY (organization_id, branch_code, sku)
            )
          ''');
          await db.execute('''
            CREATE TABLE offline_sales (
              organization_id TEXT NOT NULL,
              client_tx_id TEXT NOT NULL,
              branch_code TEXT NOT NULL,
              is_synced INTEGER NOT NULL DEFAULT 0,
              client_created_at TEXT NOT NULL,
              payload_json TEXT NOT NULL,
              PRIMARY KEY (organization_id, client_tx_id)
            )
          ''');
        },
      );
      return _db;
    } catch (_) {
      // Fallback to org-partitioned in-memory store inside headless widget tests
      return null;
    }
  }

  Future<void> saveCatalog(
    String organizationId,
    String branchCode,
    List<PosProduct> products,
  ) async {
    _memoryCatalog['$organizationId::$branchCode'] = products;
    final db = await _openDb();
    if (db == null) return;

    final batch = db.batch();
    batch.delete(
      'catalog_skus',
      where: 'organization_id = ? AND branch_code = ?',
      whereArgs: <Object>[organizationId, branchCode],
    );
    for (final prod in products) {
      batch.insert('catalog_skus', <String, Object?>{
        'organization_id': organizationId,
        'branch_code': branchCode,
        'sku': prod.sku,
        'payload_json': jsonEncode(prod.toMap()),
      });
    }
    await batch.commit(noResult: true);
  }

  Future<List<PosProduct>> loadCatalog(String organizationId, String branchCode) async {
    final db = await _openDb();
    if (db == null) {
      return _memoryCatalog['$organizationId::$branchCode'] ?? <PosProduct>[];
    }
    final rows = await db.query(
      'catalog_skus',
      where: 'organization_id = ? AND branch_code = ?',
      whereArgs: <Object>[organizationId, branchCode],
      orderBy: 'sku ASC',
    );
    return rows
        .map((r) => PosProduct.fromJson(
              jsonDecode(r['payload_json'] as String) as Map<String, dynamic>,
            ))
        .toList();
  }

  Future<void> upsertSale(String organizationId, OfflineSaleRecord sale) async {
    final list = _memorySales.putIfAbsent(organizationId, () => <OfflineSaleRecord>[]);
    list.removeWhere((s) => s.clientTxId == sale.clientTxId);
    list.insert(0, sale);

    final db = await _openDb();
    if (db == null) return;
    await db.insert(
      'offline_sales',
      <String, Object?>{
        'organization_id': organizationId,
        'client_tx_id': sale.clientTxId,
        'branch_code': sale.branchCode,
        'is_synced': sale.isSynced ? 1 : 0,
        'client_created_at': sale.clientCreatedAt,
        'payload_json': jsonEncode(sale.toStorageJson()),
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<List<OfflineSaleRecord>> loadSales(
    String organizationId,
    String branchCode, {
    bool pendingOnly = false,
  }) async {
    final db = await _openDb();
    if (db == null) {
      final list = _memorySales[organizationId] ?? <OfflineSaleRecord>[];
      return list
          .where((s) => s.branchCode == branchCode && (!pendingOnly || !s.isSynced))
          .toList();
    }
    final whereClause = pendingOnly
        ? 'organization_id = ? AND branch_code = ? AND is_synced = 0'
        : 'organization_id = ? AND branch_code = ?';
    final rows = await db.query(
      'offline_sales',
      where: whereClause,
      whereArgs: <Object>[organizationId, branchCode],
      orderBy: 'client_created_at DESC',
    );
    return rows
        .map((r) => OfflineSaleRecord.fromStorageJson(
              jsonDecode(r['payload_json'] as String) as Map<String, dynamic>,
            ))
        .toList();
  }
}
