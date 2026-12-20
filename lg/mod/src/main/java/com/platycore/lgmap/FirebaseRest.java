package com.platycore.lgmap;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;

/**
 * The Firebase Realtime Database and Auth, over their REST APIs (no Firebase
 * library, nothing Minecraft): anonymous sign-in, token refresh, GET and a
 * multi-path PATCH. Every method runs off the game thread (async) and
 * completes with the result or a {@link Failure}.
 *
 * The sign-in is kept in a small state file (uid + refresh token), so this
 * copy of the mod keeps the same uid, the one on the map's allow-list.
 */
public final class FirebaseRest {
	/** A request that failed, with a message fit for the player. */
	public static final class Failure extends RuntimeException {
		public final int status;

		Failure(int status, String message) {
			super(message);
			this.status = status;
		}
	}

	private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger("lgmap");
	private static final Gson GSON = new Gson();
	private static final SecureRandom RANDOM = new SecureRandom();

	private final String apiKey;
	private final String databaseURL;
	private final String databaseQuery; // e.g. "ns=..." for the emulator, or ""

	private final String authBase;
	private final String tokenBase;
	private final Path stateFile;
	private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

	private String uid;
	private String refreshToken;
	private String idToken;
	private long idTokenExpires;

	public FirebaseRest(String apiKey, String databaseURL, String authBase, String tokenBase, Path stateFile) {
		this.apiKey = apiKey;
		// A query in the URL (the emulator's ?ns=<namespace>) goes after the path.
		int q = databaseURL.indexOf('?');
		this.databaseURL = (q < 0 ? databaseURL : databaseURL.substring(0, q)).replaceAll("/+$", "");
		this.databaseQuery = q < 0 ? "" : databaseURL.substring(q + 1) + "&";
		this.authBase = authBase.replaceAll("/+$", "");
		this.tokenBase = tokenBase.replaceAll("/+$", "");
		this.stateFile = stateFile;
		loadState();
	}

	/** This copy's uid, or null before the first sign-in. */
	public synchronized String uid() {
		return uid;
	}

	/** Signs in (once) and resolves with the uid. */
	public CompletableFuture<String> signIn() {
		return token().thenApply(t -> uid());
	}

	/** GET a path (no leading slash); resolves with its JSON (JsonNull when empty). */
	public CompletableFuture<JsonElement> get(String path) {
		return token().thenCompose(t -> send(HttpRequest.newBuilder(dbUri(path, t)).GET()));
	}

	/** A multi-path update at the root: {"a/b": 1, "c": {...}}. */
	public CompletableFuture<JsonElement> update(JsonObject updates) {
		String body = GSON.toJson(updates);
		return token().thenCompose(t -> send(HttpRequest.newBuilder(dbUri("", t))
			.method("PATCH", HttpRequest.BodyPublishers.ofString(body))
			.header("Content-Type", "application/json")));
	}

	/** {".sv": "timestamp"}: the server's clock, filled in by the database. */
	public static JsonObject serverTimestamp() {
		JsonObject o = new JsonObject();
		o.addProperty(".sv", "timestamp");
		return o;
	}

	/** A Firebase-style push id: 20 chars, time-ordered, unique. */
	public static String pushId() {
		String chars = "-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz";
		long now = System.currentTimeMillis();
		char[] id = new char[20];
		for (int i = 7; i >= 0; i--) {
			id[i] = chars.charAt((int) (now % 64));
			now /= 64;
		}
		for (int i = 8; i < 20; i++) id[i] = chars.charAt(RANDOM.nextInt(64));
		return new String(id);
	}

	// ── Auth ────────────────────────────────────────────────────────────

	private synchronized CompletableFuture<String> token() {
		if (idToken != null && System.currentTimeMillis() < idTokenExpires - 60_000) {
			return CompletableFuture.completedFuture(idToken);
		}
		if (refreshToken != null) {
			String form = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refreshToken, StandardCharsets.UTF_8);
			HttpRequest.Builder req = HttpRequest.newBuilder(URI.create(tokenBase + "/v1/token?key=" + apiKey))
				.header("Content-Type", "application/x-www-form-urlencoded")
				.POST(HttpRequest.BodyPublishers.ofString(form));
			return send(req).thenApply(json -> {
				JsonObject o = json.getAsJsonObject();
				return signedIn(o.get("user_id").getAsString(), o.get("refresh_token").getAsString(),
					o.get("id_token").getAsString(), o.get("expires_in").getAsString());
			});
		}
		HttpRequest.Builder req = HttpRequest.newBuilder(URI.create(authBase + "/v1/accounts:signUp?key=" + apiKey))
			.header("Content-Type", "application/json")
			.POST(HttpRequest.BodyPublishers.ofString("{\"returnSecureToken\":true}"));
		return send(req).thenApply(json -> {
			JsonObject o = json.getAsJsonObject();
			return signedIn(o.get("localId").getAsString(), o.get("refreshToken").getAsString(),
				o.get("idToken").getAsString(), o.get("expiresIn").getAsString());
		});
	}

	private synchronized String signedIn(String uid, String refresh, String id, String expiresIn) {
		this.uid = uid;
		this.refreshToken = refresh;
		this.idToken = id;
		this.idTokenExpires = System.currentTimeMillis() + Long.parseLong(expiresIn) * 1000;
		saveState();
		return id;
	}

	private void loadState() {
		try {
			if (!Files.exists(stateFile)) return;
			JsonObject o = JsonParser.parseString(Files.readString(stateFile)).getAsJsonObject();
			if (o.has("uid") && o.has("refreshToken")) {
				uid = o.get("uid").getAsString();
				refreshToken = o.get("refreshToken").getAsString();
			}
		} catch (Exception e) {
			LOG.warn("lgmap: can't read {}, signing in anew", stateFile, e);
		}
	}

	private void saveState() {
		try {
			JsonObject o = new JsonObject();
			o.addProperty("uid", uid);
			o.addProperty("refreshToken", refreshToken);
			Files.createDirectories(stateFile.getParent());
			Files.writeString(stateFile, GSON.toJson(o));
		} catch (IOException e) {
			LOG.warn("lgmap: can't save {}", stateFile, e);
		}
	}

	// ── HTTP ────────────────────────────────────────────────────────────

	private URI dbUri(String path, String token) {
		return URI.create(databaseURL + "/" + path + ".json?" + databaseQuery + "auth=" + URLEncoder.encode(token, StandardCharsets.UTF_8));
	}

	private CompletableFuture<JsonElement> send(HttpRequest.Builder req) {
		return http.sendAsync(req.timeout(Duration.ofSeconds(15)).build(), HttpResponse.BodyHandlers.ofString())
			.handle((res, err) -> {
				if (err != null) throw new Failure(0, "Can't reach the map's database (" + rootCause(err) + ").");
				String body = res.body() == null ? "" : res.body();
				if (res.statusCode() / 100 == 2) return body.isEmpty() ? JsonParser.parseString("null") : JsonParser.parseString(body);
				throw new Failure(res.statusCode(), describe(res.statusCode(), body));
			});
	}

	private static String describe(int status, String body) {
		if (status == 401 || status == 403) return "Permission denied.";
		String detail = body.length() > 200 ? body.substring(0, 200) : body;
		return "The map's database said " + status + ": " + detail;
	}

	private static String rootCause(Throwable t) {
		while (t.getCause() != null) t = t.getCause();
		return t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName();
	}
}
