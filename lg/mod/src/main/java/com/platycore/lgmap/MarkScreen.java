package com.platycore.lgmap;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.CycleButton;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.Level;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

/**
 * "Mark this place": name, type and features of the spot you're standing on,
 * posted to places/<dimension>/<id> in the map's database. The limits match
 * lg/src/places.js (the rules check them too).
 */
public class MarkScreen extends Screen {
	static final int NAME_MAX = 60;
	static final int FEATURES_MAX = 8;
	static final int FEATURE_MAX = 32;

	private enum State { LOADING, NOT_ALLOWED, READY, POSTING, FAILED }

	private static final int WHITE = 0xFFFFFFFF;
	private static final int GREY = 0xFFA0A0A0;
	private static final int RED = 0xFFFF6060;
	private static final int YELLOW = 0xFFFFD060;

	// Where the player stood when the screen opened (typing doesn't move it).
	private final String dimension;
	private final BlockPos pos;

	private State state = State.LOADING;
	private String status = "Connecting to the map...";
	private List<String> types = new ArrayList<>();

	// Kept across rebuilds (the widgets are made anew when the types arrive).
	private String nameText = "";
	private String featuresText = "";
	private String typeChoice;

	private EditBox name;
	private EditBox features;
	private CycleButton<String> type;
	private Button post;

	public MarkScreen() {
		super(Component.literal("Mark this place"));
		Minecraft mc = Minecraft.getInstance();
		pos = mc.player.blockPosition();
		var dim = mc.player.level().dimension();
		dimension = dim == Level.OVERWORLD ? "overworld" : dim == Level.NETHER ? "nether" : dim == Level.END ? "end" : null;
		load();
	}

	private void load() {
		FirebaseRest fb = LgMapClient.firebase();
		if (fb == null) {
			fail(LgMapClient.configProblem());
			return;
		}
		if (dimension == null) {
			fail("The map only knows the overworld, the nether and the end.");
			return;
		}
		fb.signIn()
			.thenCompose(uid -> fb.get("allow/" + uid))
			.thenCombine(fb.get("meta/types"), (allowed, typeList) -> {
				Minecraft.getInstance().execute(() -> loaded(!allowed.isJsonNull(), typeList));
				return null;
			})
			.exceptionally(e -> {
				Minecraft.getInstance().execute(() -> fail(message(e)));
				return null;
			});
	}

	private void loaded(boolean allowed, JsonElement typeList) {
		TreeSet<String> sorted = new TreeSet<>();
		if (typeList.isJsonObject()) for (Map.Entry<String, JsonElement> e : typeList.getAsJsonObject().entrySet()) sorted.add(e.getKey());
		types = new ArrayList<>(sorted);
		if (typeChoice == null && !types.isEmpty()) typeChoice = types.contains("house") ? "house" : types.get(0);
		if (!allowed) {
			state = State.NOT_ALLOWED;
			status = "You're not on the map's allow-list yet. Send your id to the map's owner (\"Copy my id\" puts it on the clipboard): "
				+ LgMapClient.firebase().uid();
		} else if (types.isEmpty()) {
			fail("The map has no place types yet (meta/types is empty).");
			return;
		} else {
			state = State.READY;
			status = "";
		}
		rebuild();
	}

	private void fail(String why) {
		state = State.FAILED;
		status = why;
		rebuild();
	}

	private void rebuild() {
		if (isInitialized()) {
			save();
			rebuildWidgets();
		}
	}

	private void save() {
		if (name != null) nameText = name.getValue();
		if (features != null) featuresText = features.getValue();
		if (type != null) typeChoice = type.getValue();
	}

	private int left() {
		return width / 2 - 130;
	}

	private int top() {
		return Math.max(10, height / 2 - 100);
	}

	@Override
	protected void init() {
		int x = left();
		int y = top() + 40;

		name = new EditBox(font, x, y + 10, 260, 20, Component.literal("Name"));
		name.setMaxLength(NAME_MAX);
		name.setHint(Component.literal("e.g. Gary's Questionable Tower"));
		name.setValue(nameText);
		addRenderableWidget(name);

		if (!types.isEmpty()) {
			type = CycleButton.builder((String t) -> Component.literal(t), typeChoice)
				.withValues(types)
				.create(x, y + 46, 260, 20, Component.literal("Type"));
			addRenderableWidget(type);
		} else {
			type = null;
		}

		features = new EditBox(font, x, y + 82, 260, 20, Component.literal("Features"));
		features.setMaxLength(FEATURES_MAX * (FEATURE_MAX + 2));
		features.setHint(Component.literal("optional, comma-separated: portal, farm"));
		features.setValue(featuresText);
		addRenderableWidget(features);

		int by = y + 140;
		post = Button.builder(Component.literal("Post to the map"), b -> post()).bounds(x, by, 125, 20).build();
		post.active = state == State.READY || state == State.FAILED && !types.isEmpty();
		addRenderableWidget(post);
		addRenderableWidget(Button.builder(Component.literal("Cancel"), b -> onClose()).bounds(x + 135, by, 125, 20).build());
		if (state == State.NOT_ALLOWED) {
			addRenderableWidget(Button.builder(Component.literal("Copy my id"),
				b -> minecraft.keyboardHandler.setClipboard(LgMapClient.firebase().uid())).bounds(x, by + 24, 260, 20).build());
		}
		setInitialFocus(name);
	}

	@Override
	public void extractRenderState(GuiGraphicsExtractor g) {
		super.extractRenderState(g);
		int x = left();
		int y = top();
		g.centeredText(font, title, width / 2, y, WHITE);
		String where = (dimension == null ? "?" : Character.toUpperCase(dimension.charAt(0)) + dimension.substring(1))
			+ "   X " + pos.getX() + "   Y " + pos.getY() + "   Z " + pos.getZ();
		g.centeredText(font, where, width / 2, y + 16, GREY);
		g.text(font, "Name", x, y + 40, GREY);
		g.text(font, "Type", x, y + 76, GREY);
		g.text(font, "Features", x, y + 112, GREY);
		if (!status.isEmpty()) {
			int color = state == State.FAILED ? RED : state == State.NOT_ALLOWED ? YELLOW : GREY;
			int sy = top() + 40 + 140 + (state == State.NOT_ALLOWED ? 50 : 26);
			g.textWithWordWrap(font, Component.literal(status), x, sy, 260, color);
		}
	}

	private void post() {
		save();
		String placeName = nameText.strip();
		if (placeName.isEmpty()) {
			status = "Give the place a name.";
			state = State.FAILED;
			return;
		}
		JsonArray featureList = new JsonArray();
		for (String f : featuresText.split(",")) {
			String s = f.strip();
			if (s.isEmpty()) continue;
			if (s.length() > FEATURE_MAX) s = s.substring(0, FEATURE_MAX);
			featureList.add(s);
		}
		if (featureList.size() > FEATURES_MAX) {
			status = "At most " + FEATURES_MAX + " features.";
			state = State.FAILED;
			return;
		}
		FirebaseRest fb = LgMapClient.firebase();
		JsonObject place = new JsonObject();
		place.addProperty("name", placeName);
		place.addProperty("x", pos.getX());
		place.addProperty("y", pos.getY());
		place.addProperty("z", pos.getZ());
		place.addProperty("type", typeChoice);
		if (!featureList.isEmpty()) place.add("features", featureList);
		place.addProperty("by", fb.uid());
		place.addProperty("who", LgMapClient.playerName());
		place.add("at", FirebaseRest.serverTimestamp());
		JsonObject updates = new JsonObject();
		updates.add("places/" + dimension + "/" + FirebaseRest.pushId(), place);
		updates.add("last/" + fb.uid(), FirebaseRest.serverTimestamp());

		state = State.POSTING;
		status = "Posting...";
		post.active = false;
		fb.update(updates).whenComplete((ok, e) -> Minecraft.getInstance().execute(() -> {
			if (e == null) {
				onClose();
				if (minecraft.player != null) {
					minecraft.player.sendSystemMessage(Component.literal("Posted \"" + placeName + "\" to the map (platycore.com/lg/)."));
				}
			} else {
				String why = message(e);
				fail(why.equals("Permission denied.")
					? "The map refused it: too soon after your last post (wait a few seconds), or you're no longer on the allow-list."
					: why);
			}
		}));
	}

	private static String message(Throwable e) {
		while ((e instanceof java.util.concurrent.CompletionException || e instanceof java.util.concurrent.ExecutionException) && e.getCause() != null) {
			e = e.getCause();
		}
		if (e instanceof FirebaseRest.Failure) return e.getMessage();
		LgMapClient.LOG.warn("lgmap: request failed", e);
		return "Something went wrong: " + e;
	}

	@Override
	public boolean isPauseScreen() {
		return false;
	}
}
