import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import '../config/neon_config.dart';

class NeonApiException implements Exception {
  final String message;
  final String? code;
  final int? statusCode;

  const NeonApiException({
    required this.message,
    this.code,
    this.statusCode,
  });

  @override
  String toString() => 'NeonApiException($statusCode, $code): $message';
}

class NeonAuthException implements Exception {
  final String message;
  final String? statusCode;

  const NeonAuthException(this.message, {this.statusCode});

  @override
  String toString() => 'NeonAuthException($statusCode): $message';
}

class FileOptions {
  final bool upsert;
  final String? contentType;

  const FileOptions({this.upsert = false, this.contentType});
}

enum SignOutScope { local, global, others }

class UserAttributes {
  final String? password;
  final Map<String, dynamic>? data;

  const UserAttributes({this.password, this.data});
}

class NeonUser {
  final String id;
  final String? email;
  final Map<String, dynamic> appMetadata;
  final Map<String, dynamic> userMetadata;

  NeonUser({
    required this.id,
    this.email,
    this.appMetadata = const {},
    this.userMetadata = const {},
  });

  factory NeonUser.fromJson(Map<String, dynamic> json) {
    return NeonUser(
      id: (json['id'] ?? '').toString(),
      email: json['email']?.toString(),
      appMetadata: Map<String, dynamic>.from(json['app_metadata'] ?? const {}),
      userMetadata:
          Map<String, dynamic>.from(json['user_metadata'] ?? const {}),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'email': email,
        'app_metadata': appMetadata,
        'user_metadata': userMetadata,
      };
}

class NeonSession {
  final String accessToken;
  final String? refreshToken;
  final int? expiresAt;
  final NeonUser user;

  NeonSession({
    required this.accessToken,
    this.refreshToken,
    this.expiresAt,
    required this.user,
  });

  bool get isExpired {
    if (expiresAt == null) return false;
    final nowSec = DateTime.now().millisecondsSinceEpoch ~/ 1000;
    return nowSec >= (expiresAt! - 15);
  }

  factory NeonSession.fromJson(Map<String, dynamic> json) {
    return NeonSession(
      accessToken: (json['access_token'] ?? '').toString(),
      refreshToken: json['refresh_token']?.toString(),
      expiresAt: json['expires_at'] is int
          ? json['expires_at'] as int
          : int.tryParse(json['expires_at']?.toString() ?? ''),
      user: NeonUser.fromJson(
          Map<String, dynamic>.from(json['user'] ?? const {})),
    );
  }

  Map<String, dynamic> toJson() => {
        'access_token': accessToken,
        'refresh_token': refreshToken,
        'expires_at': expiresAt,
        'user': user.toJson(),
      };
}

class NeonAuthResponse {
  final NeonSession? session;
  final NeonUser? user;

  NeonAuthResponse({this.session, this.user});
}

class NeonAuthState {
  final String event;
  final NeonSession? session;

  NeonAuthState(this.event, this.session);
}

class NeonAuthClient {
  static const String _sessionKey = 'internpulse_neon_session_v1';
  final NeonApiClient _api;
  final StreamController<NeonAuthState> _authController =
      StreamController<NeonAuthState>.broadcast();

  NeonSession? _currentSession;

  NeonAuthClient(this._api);

  NeonSession? get currentSession => _currentSession;
  NeonUser? get currentUser => _currentSession?.user;
  Stream<NeonAuthState> get onAuthStateChange => _authController.stream;

  Future<void> restoreFromPrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_sessionKey);
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw) as Map<String, dynamic>;
        _currentSession = NeonSession.fromJson(decoded);
      }
    } catch (_) {
      _currentSession = null;
    }
  }

  Future<void> _persistSession(NeonSession? session, String event) async {
    _currentSession = session;
    try {
      final prefs = await SharedPreferences.getInstance();
      if (session == null) {
        await prefs.remove(_sessionKey);
      } else {
        await prefs.setString(_sessionKey, jsonEncode(session.toJson()));
      }
    } catch (_) {
      // ignore storage errors in tests
    }
    _authController.add(NeonAuthState(event, session));
  }

  Future<NeonAuthResponse> signInWithPassword({
    required String email,
    required String password,
  }) async {
    final res = await _api._postJson('/api/auth/signin', {
      'email': email,
      'password': password,
    });
    final sessionMap = res['data']?['session'];
    final userMap = res['data']?['user'];
    if (sessionMap == null || userMap == null) {
      throw NeonAuthException(
        res['error']?['message']?.toString() ?? 'Invalid login credentials',
        statusCode: '401',
      );
    }
    final session = NeonSession.fromJson(Map<String, dynamic>.from(sessionMap));
    await _persistSession(session, 'SIGNED_IN');
    return NeonAuthResponse(session: session, user: session.user);
  }

  Future<NeonAuthResponse> signUp({
    required String email,
    required String password,
    Map<String, dynamic>? data,
  }) async {
    final res = await _api._postJson('/api/auth/signup', {
      'email': email,
      'password': password,
      'data': data ?? const {},
    });
    final userMap = res['data']?['user'];
    final sessionMap = res['data']?['session'];
    final user = userMap != null
        ? NeonUser.fromJson(Map<String, dynamic>.from(userMap))
        : null;
    final session = sessionMap != null
        ? NeonSession.fromJson(Map<String, dynamic>.from(sessionMap))
        : null;
    if (session != null && _currentSession == null) {
      await _persistSession(session, 'SIGNED_IN');
    }
    return NeonAuthResponse(session: session, user: user);
  }

  Future<NeonAuthResponse> refreshSession() async {
    final refreshToken = _currentSession?.refreshToken;
    if (refreshToken == null || refreshToken.isEmpty) {
      await _persistSession(null, 'SIGNED_OUT');
      throw const NeonAuthException('Session expired', statusCode: '401');
    }
    final res = await _api._postJson('/api/auth/refresh', {
      'refresh_token': refreshToken,
    });
    final sessionMap = res['data']?['session'];
    if (sessionMap == null) {
      await _persistSession(null, 'SIGNED_OUT');
      throw const NeonAuthException('Session refresh failed',
          statusCode: '401');
    }
    final session = NeonSession.fromJson(Map<String, dynamic>.from(sessionMap));
    await _persistSession(session, 'TOKEN_REFRESHED');
    return NeonAuthResponse(session: session, user: session.user);
  }

  Future<void> resetPasswordForEmail(String email) async {
    await _api._postJson('/api/auth/reset-password', {'email': email});
  }

  Future<void> updateUser(UserAttributes attributes) async {
    await _api._patchJson('/api/auth/user', {
      if (attributes.password != null) 'password': attributes.password,
      if (attributes.data != null) 'data': attributes.data,
    });
  }

  Future<void> signOut({SignOutScope scope = SignOutScope.local}) async {
    try {
      await _api._postJson('/api/auth/signout', {
        'scope': scope.name,
        'refresh_token': _currentSession?.refreshToken,
      });
    } catch (_) {
      // best effort revocation
    }
    if (scope != SignOutScope.others) {
      await _persistSession(null, 'SIGNED_OUT');
    }
  }
}

class NeonQueryBuilder implements Future<dynamic> {
  final NeonApiClient _api;
  final String _table;
  String _action = 'select';
  String _selectCols = '*';
  dynamic _payload;
  String? _onConflict;
  final List<Map<String, dynamic>> _filters = [];
  final List<Map<String, dynamic>> _order = [];
  int? _limit;
  int? _offset;
  bool _single = false;
  bool _maybeSingle = false;
  Future<dynamic>? _cachedFuture;

  NeonQueryBuilder(this._api, this._table);

  NeonQueryBuilder select([String columns = '*']) {
    if (_action == 'select' || columns != '*') {
      _selectCols = columns;
    }
    return this;
  }

  NeonQueryBuilder insert(dynamic values) {
    _action = 'insert';
    _payload = values;
    return this;
  }

  NeonQueryBuilder update(Map<String, dynamic> values) {
    _action = 'update';
    _payload = values;
    return this;
  }

  NeonQueryBuilder upsert(dynamic values, {String? onConflict}) {
    _action = 'upsert';
    _payload = values;
    _onConflict = onConflict;
    return this;
  }

  NeonQueryBuilder delete() {
    _action = 'delete';
    return this;
  }

  NeonQueryBuilder eq(String column, dynamic value) {
    _filters.add({'op': 'eq', 'column': column, 'value': value});
    return this;
  }

  NeonQueryBuilder neq(String column, dynamic value) {
    _filters.add({'op': 'neq', 'column': column, 'value': value});
    return this;
  }

  NeonQueryBuilder gt(String column, dynamic value) {
    _filters.add({'op': 'gt', 'column': column, 'value': value});
    return this;
  }

  NeonQueryBuilder gte(String column, dynamic value) {
    _filters.add({'op': 'gte', 'column': column, 'value': value});
    return this;
  }

  NeonQueryBuilder lt(String column, dynamic value) {
    _filters.add({'op': 'lt', 'column': column, 'value': value});
    return this;
  }

  NeonQueryBuilder lte(String column, dynamic value) {
    _filters.add({'op': 'lte', 'column': column, 'value': value});
    return this;
  }

  NeonQueryBuilder inFilter(String column, List<dynamic> values) {
    _filters.add({'op': 'in', 'column': column, 'value': values});
    return this;
  }

  NeonQueryBuilder isFilter(String column, dynamic value) {
    _filters.add({'op': 'is', 'column': column, 'value': value});
    return this;
  }

  NeonQueryBuilder ilike(String column, String pattern) {
    _filters.add({'op': 'ilike', 'column': column, 'value': pattern});
    return this;
  }

  NeonQueryBuilder or(String expr) {
    _filters.add({'op': 'or', 'value': expr});
    return this;
  }

  NeonQueryBuilder order(String column, {bool ascending = true}) {
    _order.add({'column': column, 'ascending': ascending});
    return this;
  }

  NeonQueryBuilder limit(int count) {
    _limit = count;
    return this;
  }

  NeonQueryBuilder range(int from, int to) {
    _offset = from;
    _limit = (to - from + 1).clamp(1, 1000);
    return this;
  }

  NeonQueryBuilder single() {
    _single = true;
    return this;
  }

  NeonQueryBuilder maybeSingle() {
    _maybeSingle = true;
    return this;
  }

  NeonStreamBuilder stream({required List<String> primaryKey}) {
    return NeonStreamBuilder(this);
  }

  Future<dynamic> _execute() {
    _cachedFuture ??= _api._runQuery({
      'table': _table,
      'action': _action,
      'select': _selectCols,
      if (_payload != null) 'data': _payload,
      if (_onConflict != null) 'onConflict': _onConflict,
      'filters': _filters,
      'order': _order,
      if (_limit != null) 'limit': _limit,
      if (_offset != null) 'offset': _offset,
      'single': _single,
      'maybeSingle': _maybeSingle,
    });
    return _cachedFuture!;
  }

  @override
  Stream<dynamic> asStream() => _execute().asStream();

  @override
  Future<dynamic> catchError(Function onError,
          {bool Function(Object error)? test}) =>
      _execute().catchError(onError, test: test);

  @override
  Future<R> then<R>(FutureOr<R> Function(dynamic value) onValue,
          {Function? onError}) =>
      _execute().then(onValue, onError: onError);

  @override
  Future<dynamic> timeout(Duration timeLimit,
          {FutureOr<dynamic> Function()? onTimeout}) =>
      _execute().timeout(timeLimit, onTimeout: onTimeout);

  @override
  Future<dynamic> whenComplete(FutureOr<void> Function() action) =>
      _execute().whenComplete(action);
}

class NeonStreamBuilder {
  final NeonQueryBuilder _builder;

  NeonStreamBuilder(this._builder);

  NeonStreamBuilder eq(String column, dynamic value) {
    _builder.eq(column, value);
    return this;
  }

  NeonStreamBuilder order(String column, {bool ascending = true}) {
    _builder.order(column, ascending: ascending);
    return this;
  }

  NeonStreamBuilder limit(int count) {
    _builder.limit(count);
    return this;
  }

  Stream<List<Map<String, dynamic>>> _poll() async* {
    Future<List<Map<String, dynamic>>> fetchList() async {
      final res = await _builder._api._runQuery({
        'table': _builder._table,
        'action': 'select',
        'select': _builder._selectCols,
        'filters': _builder._filters,
        'order': _builder._order,
        if (_builder._limit != null) 'limit': _builder._limit,
      });
      if (res is List) {
        return res.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
      return [];
    }

    yield await fetchList();
    yield* Stream.periodic(const Duration(seconds: 20))
        .asyncMap((_) => fetchList());
  }

  Stream<R> map<R>(R Function(List<Map<String, dynamic>> event) convert) {
    return _poll().map(convert);
  }

  Stream<R> asyncMap<R>(
      FutureOr<R> Function(List<Map<String, dynamic>> event) convert) {
    return _poll().asyncMap(convert);
  }
}

class NeonStorageBucket {
  final NeonApiClient _api;
  final String _bucket;

  NeonStorageBucket(this._api, this._bucket);

  Future<void> uploadBinary(
    String path,
    Uint8List bytes, {
    FileOptions? fileOptions,
  }) async {
    await _api
        ._postJson('/api/storage/${Uri.encodeComponent(_bucket)}/upload', {
      'path': path,
      'contentType': fileOptions?.contentType ?? 'image/png',
      'contentBase64': base64Encode(bytes),
    });
  }

  Future<String> createSignedUrl(String path, int expiresInSeconds) async {
    final encodedPath = path.split('/').map(Uri.encodeComponent).join('/');
    return '${_api.baseUrl}/api/storage/${Uri.encodeComponent(_bucket)}/$encodedPath';
  }
}

class NeonStorageClient {
  final NeonApiClient _api;
  NeonStorageClient(this._api);

  NeonStorageBucket from(String bucket) => NeonStorageBucket(_api, bucket);
}

class NeonApiClient {
  final String baseUrl;
  final http.Client _http;
  late final NeonAuthClient auth;
  late final NeonStorageClient storage;

  NeonApiClient({String? baseUrl, http.Client? httpClient})
      : baseUrl =
            (baseUrl ?? NeonConfig.apiBaseUrl).replaceAll(RegExp(r'/+$'), ''),
        _http = httpClient ?? http.Client() {
    auth = NeonAuthClient(this);
    storage = NeonStorageClient(this);
  }

  NeonQueryBuilder from(String table) => NeonQueryBuilder(this, table);

  Future<dynamic> rpc(String fn, {Map<String, dynamic>? params}) async {
    final res = await _postJson(
        '/api/db/rpc/${Uri.encodeComponent(fn)}', params ?? const {});
    return res['data'];
  }

  Map<String, String> _headers() {
    final token = auth.currentSession?.accessToken;
    return {
      'Content-Type': 'application/json',
      if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
    };
  }

  Future<dynamic> _runQuery(Map<String, dynamic> body) async {
    final res = await _postJson('/api/db/query', body);
    return res['data'];
  }

  Future<Map<String, dynamic>> _postJson(
      String path, Map<String, dynamic> body) async {
    final uri = Uri.parse('$baseUrl$path');
    final response = await _http
        .post(uri, headers: _headers(), body: jsonEncode(body))
        .timeout(NeonConfig.requestTimeout);
    return _decodeAndValidate(response);
  }

  Future<Map<String, dynamic>> _patchJson(
      String path, Map<String, dynamic> body) async {
    final uri = Uri.parse('$baseUrl$path');
    final response = await _http
        .patch(uri, headers: _headers(), body: jsonEncode(body))
        .timeout(NeonConfig.requestTimeout);
    return _decodeAndValidate(response);
  }

  Map<String, dynamic> _decodeAndValidate(http.Response response) {
    final Map<String, dynamic> parsed = response.body.isNotEmpty
        ? Map<String, dynamic>.from(jsonDecode(response.body) as Map)
        : {};
    final error = parsed['error'];
    if (response.statusCode >= 400 || error != null) {
      final msg = error is Map
          ? (error['message'] ?? 'Request failed').toString()
          : 'Request failed with HTTP ${response.statusCode}';
      if (response.statusCode == 401) {
        throw NeonAuthException(msg, statusCode: '401');
      }
      if (response.statusCode == 406) {
        throw NeonApiException(
            message: msg, code: 'NOT_FOUND', statusCode: 406);
      }
      throw NeonApiException(message: msg, statusCode: response.statusCode);
    }
    return parsed;
  }
}
