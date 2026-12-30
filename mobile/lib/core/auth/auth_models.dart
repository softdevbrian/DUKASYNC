class AuthOrganization {
  const AuthOrganization({
    required this.id,
    required this.name,
    required this.slug,
    required this.kraPin,
    required this.isDemo,
  });

  final String id;
  final String name;
  final String slug;
  final String kraPin;
  final bool isDemo;

  factory AuthOrganization.fromJson(Map<String, dynamic> json) {
    return AuthOrganization(
      id: json['id'].toString(),
      name: (json['name'] ?? 'DukaSync Store') as String,
      slug: (json['slug'] ?? '') as String,
      kraPin: (json['kra_pin'] ?? '') as String,
      isDemo: (json['is_demo'] as bool?) ?? false,
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'name': name,
        'slug': slug,
        'kra_pin': kraPin,
        'is_demo': isDemo,
      };
}

class AuthUser {
  const AuthUser({
    required this.id,
    required this.email,
    required this.fullName,
    required this.role,
    required this.isEmailVerified,
    this.assignedBranchCodes = const <String>[],
  });

  final String id;
  final String email;
  final String fullName;
  final String role;
  final bool isEmailVerified;
  final List<String> assignedBranchCodes;

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    final List<dynamic> rawCodes =
        (json['assigned_branch_codes'] as List<dynamic>?) ?? <dynamic>[];
    return AuthUser(
      id: json['id'].toString(),
      email: (json['email'] ?? '') as String,
      fullName: (json['full_name'] ?? 'Operator') as String,
      role: (json['role'] ?? 'CASHIER') as String,
      isEmailVerified: (json['is_email_verified'] as bool?) ?? true,
      assignedBranchCodes: rawCodes.map((dynamic e) => e.toString()).toList(),
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'email': email,
        'full_name': fullName,
        'role': role,
        'is_email_verified': isEmailVerified,
        'assigned_branch_codes': assignedBranchCodes,
      };
}

class BranchSummary {
  const BranchSummary({
    required this.id,
    required this.code,
    required this.name,
    required this.branchType,
    this.kraPin = '',
    this.mpesaTillNumber = '',
  });

  final String id;
  final String code;
  final String name;
  final String branchType;
  final String kraPin;
  final String mpesaTillNumber;

  factory BranchSummary.fromJson(Map<String, dynamic> json) {
    return BranchSummary(
      id: json['id'].toString(),
      code: (json['code'] ?? 'MAIN-01') as String,
      name: (json['name'] ?? 'Main Store') as String,
      branchType: (json['branch_type'] ?? 'RETAIL_DEPOT') as String,
      kraPin: (json['kra_pin'] ?? '') as String,
      mpesaTillNumber: (json['mpesa_till_number'] ?? '') as String,
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'code': code,
        'name': name,
        'branch_type': branchType,
        'kra_pin': kraPin,
        'mpesa_till_number': mpesaTillNumber,
      };
}

class TerminalSummary {
  const TerminalSummary({
    required this.terminalCode,
    required this.branchCode,
    required this.devicePlatform,
  });

  final String terminalCode;
  final String branchCode;
  final String devicePlatform;

  factory TerminalSummary.fromJson(Map<String, dynamic> json) {
    return TerminalSummary(
      terminalCode: (json['terminal_code'] ?? 'POS-01') as String,
      branchCode: (json['branch_code'] ?? 'MAIN-01') as String,
      devicePlatform: (json['device_platform'] ?? 'FLUTTER_TABLET') as String,
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'terminal_code': terminalCode,
        'branch_code': branchCode,
        'device_platform': devicePlatform,
      };
}

class DemoPersona {
  const DemoPersona({
    required this.persona,
    required this.label,
    required this.role,
    required this.email,
    required this.description,
  });

  final String persona;
  final String label;
  final String role;
  final String email;
  final String description;

  factory DemoPersona.fromJson(Map<String, dynamic> json) {
    return DemoPersona(
      persona: (json['persona'] ?? 'manager') as String,
      label: (json['label'] ?? 'Demo Store Manager') as String,
      role: (json['role'] ?? 'STORE_MANAGER') as String,
      email: (json['email'] ?? '') as String,
      description: (json['description'] ?? '') as String,
    );
  }
}
