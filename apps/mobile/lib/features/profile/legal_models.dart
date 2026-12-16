class LegalPolicySummary {
  const LegalPolicySummary({
    required this.id,
    required this.slug,
    required this.route,
    required this.title,
    required this.shortTitle,
    required this.documentHeading,
    required this.version,
    required this.effectiveDate,
    required this.lastUpdated,
    required this.description,
    required this.sectionCount,
  });

  factory LegalPolicySummary.fromJson(Map<String, dynamic> json) {
    return LegalPolicySummary(
      id: json['id']?.toString() ?? '',
      slug: json['slug']?.toString() ?? '',
      route: json['route']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      shortTitle: json['shortTitle']?.toString() ?? '',
      documentHeading: json['documentHeading']?.toString() ?? '',
      version: json['version']?.toString() ?? '',
      effectiveDate: json['effectiveDate']?.toString() ?? '',
      lastUpdated: json['lastUpdated']?.toString() ?? '',
      description: json['description']?.toString() ?? '',
      sectionCount: json['sectionCount'] is int
          ? json['sectionCount'] as int
          : int.tryParse(json['sectionCount']?.toString() ?? '') ?? 0,
    );
  }

  final String id;
  final String slug;
  final String route;
  final String title;
  final String shortTitle;
  final String documentHeading;
  final String version;
  final String effectiveDate;
  final String lastUpdated;
  final String description;
  final int sectionCount;
}

class LegalPolicyBundle {
  const LegalPolicyBundle({
    required this.version,
    required this.effectiveDate,
    required this.lastUpdated,
    required this.policies,
  });

  factory LegalPolicyBundle.fromJson(Map<String, dynamic> json) {
    final List<dynamic> raw =
        json['policies'] is List ? json['policies'] as List<dynamic> : <dynamic>[];
    return LegalPolicyBundle(
      version: json['version']?.toString() ?? '',
      effectiveDate: json['effectiveDate']?.toString() ?? '',
      lastUpdated: json['lastUpdated']?.toString() ?? '',
      policies: raw
          .whereType<Map>()
          .map((Map policy) =>
              LegalPolicySummary.fromJson(Map<String, dynamic>.from(policy)))
          .toList(),
    );
  }

  final String version;
  final String effectiveDate;
  final String lastUpdated;
  final List<LegalPolicySummary> policies;
}

class LegalBlock {
  const LegalBlock({
    required this.type,
    this.text,
    this.items,
    this.id,
    this.number,
    this.title,
    this.blocks,
  });

  factory LegalBlock.fromJson(Map<String, dynamic> json) {
    final String type = json['type']?.toString() ?? '';
    if (type == 'subsection') {
      final List<dynamic> rawBlocks =
          json['blocks'] is List ? json['blocks'] as List<dynamic> : <dynamic>[];
      return LegalBlock(
        type: type,
        id: json['id']?.toString(),
        number: json['number']?.toString(),
        title: json['title']?.toString(),
        blocks: rawBlocks
            .whereType<Map>()
            .map((Map block) =>
                LegalBlock.fromJson(Map<String, dynamic>.from(block)))
            .toList(),
      );
    }
    if (type == 'list') {
      final List<dynamic> rawItems =
          json['items'] is List ? json['items'] as List<dynamic> : <dynamic>[];
      return LegalBlock(
        type: type,
        items: rawItems.map((dynamic item) => item.toString()).toList(),
      );
    }
    return LegalBlock(
      type: 'paragraph',
      text: json['text']?.toString() ?? '',
    );
  }

  final String type;
  final String? text;
  final List<String>? items;
  final String? id;
  final String? number;
  final String? title;
  final List<LegalBlock>? blocks;
}

class LegalSection {
  const LegalSection({
    required this.id,
    required this.number,
    required this.displayNumber,
    required this.title,
    this.group,
    required this.blocks,
  });

  factory LegalSection.fromJson(Map<String, dynamic> json) {
    final List<dynamic> rawBlocks =
        json['blocks'] is List ? json['blocks'] as List<dynamic> : <dynamic>[];
    return LegalSection(
      id: json['id']?.toString() ?? '',
      number: json['number']?.toString() ?? '',
      displayNumber: json['displayNumber']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      group: json['group']?.toString(),
      blocks: rawBlocks
          .whereType<Map>()
          .map((Map block) =>
              LegalBlock.fromJson(Map<String, dynamic>.from(block)))
          .toList(),
    );
  }

  final String id;
  final String number;
  final String displayNumber;
  final String title;
  final String? group;
  final List<LegalBlock> blocks;
}

class LegalDocument {
  const LegalDocument({
    required this.id,
    required this.slug,
    required this.route,
    required this.title,
    required this.documentHeading,
    required this.version,
    required this.effectiveDate,
    required this.lastUpdated,
    required this.description,
    required this.preamble,
    required this.sections,
  });

  factory LegalDocument.fromJson(Map<String, dynamic> json) {
    final List<dynamic> rawPreamble =
        json['preamble'] is List ? json['preamble'] as List<dynamic> : <dynamic>[];
    final List<dynamic> rawSections =
        json['sections'] is List ? json['sections'] as List<dynamic> : <dynamic>[];
    return LegalDocument(
      id: json['id']?.toString() ?? '',
      slug: json['slug']?.toString() ?? '',
      route: json['route']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      documentHeading: json['documentHeading']?.toString() ?? '',
      version: json['version']?.toString() ?? '',
      effectiveDate: json['effectiveDate']?.toString() ?? '',
      lastUpdated: json['lastUpdated']?.toString() ?? '',
      description: json['description']?.toString() ?? '',
      preamble: rawPreamble.map((dynamic item) => item.toString()).toList(),
      sections: rawSections
          .whereType<Map>()
          .map((Map section) =>
              LegalSection.fromJson(Map<String, dynamic>.from(section)))
          .toList(),
    );
  }

  final String id;
  final String slug;
  final String route;
  final String title;
  final String documentHeading;
  final String version;
  final String effectiveDate;
  final String lastUpdated;
  final String description;
  final List<String> preamble;
  final List<LegalSection> sections;
}

class PendingPolicyUpdate {
  const PendingPolicyUpdate({
    required this.policyId,
    required this.title,
    required this.route,
    required this.acceptedVersion,
    required this.currentVersion,
  });

  factory PendingPolicyUpdate.fromJson(Map<String, dynamic> json) {
    return PendingPolicyUpdate(
      policyId: json['policyId']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      route: json['route']?.toString() ?? '',
      acceptedVersion: json['acceptedVersion']?.toString() ?? '',
      currentVersion: json['currentVersion']?.toString() ?? '',
    );
  }

  final String policyId;
  final String title;
  final String route;
  final String acceptedVersion;
  final String currentVersion;
}

class LegalAcceptanceStatus {
  const LegalAcceptanceStatus({
    required this.pendingUpdates,
  });

  factory LegalAcceptanceStatus.fromJson(Map<String, dynamic> json) {
    final List<dynamic> rawPending =
        json['pendingUpdates'] is List
            ? json['pendingUpdates'] as List<dynamic>
            : <dynamic>[];
    return LegalAcceptanceStatus(
      pendingUpdates: rawPending
          .whereType<Map>()
          .map((Map item) =>
              PendingPolicyUpdate.fromJson(Map<String, dynamic>.from(item)))
          .toList(),
    );
  }

  final List<PendingPolicyUpdate> pendingUpdates;
}
