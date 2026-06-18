(function () {
  "use strict";

  const OPENFREEMAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
  const OPENFREEMAP_VECTOR_SOURCE_URL = "https://tiles.openfreemap.org/planet";
  const BUILDING_SOURCE_ID = "openfreemap-buildings";
  const BUILDING_LAYER_ID = "samurai-3d-buildings";
  const ROUTE_SOURCE_ID = "samurai-route";
  const ROUTE_PROGRESS_SOURCE_ID = "samurai-route-progress";
  const ROUTE_LAYER_ID = "samurai-route-line";
  const ROUTE_PROGRESS_LAYER_ID = "samurai-route-progress-line";
  const PRELOAD_MAP_CONTAINER_ID = "preload-map";
  const PRELOAD_TIMEOUT_MS = 3500;
  const CAMERA_WAIT_APPROACH_MS = 2000;
  const CAMERA_WAIT_FINAL_MS = 2800;
  const CAMERA_WAIT_WIDE_MS = 1800;
  const AUTOPLAY_PAUSE_AFTER_ORBIT = 700;
  const PANEL_TYPE_CLASSES = [
    "opening",
    "history",
    "worldcup",
    "overview",
    "match",
    "special",
    "climax",
    "summary",
    "ending",
  ];
  const PANEL_RESULT_CLASSES = ["win", "draw", "loss"];
  const CAMERA_PROFILES = {
    opening: {
      duration: 6000,
      curve: 1.55,
      orbitMinDuration: 10000,
      orbitMinDegrees: 80,
      wideScene: true,
    },
    history: {
      duration: 6200,
      curve: 1.65,
      orbitMinDuration: 10000,
      orbitMinDegrees: 70,
      wideScene: true,
    },
    worldcup: {
      duration: 6000,
      curve: 1.55,
      orbitMinDuration: 9000,
      orbitMinDegrees: 70,
      wideScene: true,
    },
    overview: {
      duration: 6600,
      curve: 1.65,
      orbitMinDuration: 10500,
      orbitMinDegrees: 90,
      wideScene: true,
    },
    summary: {
      duration: 6600,
      curve: 1.65,
      orbitMinDuration: 11500,
      orbitMinDegrees: 90,
      wideScene: true,
    },
    ending: {
      duration: 7000,
      curve: 1.7,
      orbitMinDuration: 12000,
      orbitMinDegrees: 100,
      wideScene: true,
    },
    match: {
      approachDuration: 3200,
      finalDuration: 3700,
      curve: 1.35,
      orbitMinDuration: 6800,
      orbitMaxDuration: 10000,
      orbitMinDegrees: 55,
      twoStage: true,
    },
    climax: {
      approachDuration: 3900,
      finalDuration: 5000,
      curve: 1.5,
      orbitMinDuration: 15000,
      orbitMinDegrees: 100,
      twoStage: true,
      pullBackAfterOrbit: true,
    },
    special: {
      duration: 5200,
      curve: 1.55,
      orbitMinDuration: 9500,
      orbitMinDegrees: 80,
      wideScene: true,
    },
  };

  const storyScenes = Array.isArray(window.scenes) ? window.scenes : [];
  const routeScenes = storyScenes.filter(isRouteScene);

  const elements = {
    panel: document.querySelector(".story-panel"),
    title: document.getElementById("scene-title"),
    subtitle: document.getElementById("scene-subtitle"),
    description: document.getElementById("scene-description"),
    details: document.getElementById("scene-details"),
    badge: document.getElementById("scene-badge"),
    counter: document.getElementById("scene-counter"),
    type: document.getElementById("scene-type"),
    progressValue: document.getElementById("scene-progress-value"),
    progressBar: document.getElementById("scene-progress-bar"),
    prevButton: document.getElementById("prev-button"),
    nextButton: document.getElementById("next-button"),
    playButton: document.getElementById("play-button"),
  };

  let map;
  let preloadMap = null;
  let isPreloadMapReady = false;
  let preloadRequestToken = 0;
  let preloadTimeoutId = null;
  let preloadingSceneIndex = null;
  let preloadedSceneIndex = null;
  let pendingPreloadSceneIndex = null;
  let currentSceneIndex = 0;
  let currentPopup = null;
  let orbitTimerId = null;
  let autoplayTimerId = null;
  let isAutoplaying = false;
  let activeSceneToken = 0;
  const cameraWaitTimerIds = new Set();
  const sceneMarkers = new Map();
  const venueMarkers = new Map();

  if (!storyScenes.length) {
    updatePanel({
      title: "シーンがありません",
      subtitle: "data/scenes.jsを確認してください",
      description: "scenes配列を読み込めなかったため、地図を開始できません。",
      type: "opening",
    });
    return;
  }

  const isMapLibreReady =
    window.maplibregl && typeof window.maplibregl.Map === "function";
  const canCheckMapLibreSupport =
    window.maplibregl && typeof window.maplibregl.supported === "function";

  if (!isMapLibreReady || (canCheckMapLibreSupport && !maplibregl.supported())) {
    updatePanel({
      title: "WebGLを利用できません",
      subtitle: "ブラウザ設定または端末環境を確認してください",
      description:
        "MapLibre GL JSはWebGLを使って地図を描画します。この環境ではWebGLが無効、または未対応の可能性があります。",
      type: "opening",
    });
    return;
  }

  initMap();
  bindControls();

  // プロトタイプ検証用。ブラウザのコンソールから現在状態を確認できるようにする。
  window.storyMapApp = {
    getMap: () => map,
    getPreloadMap: () => preloadMap,
    getPreloadState: () => ({
      isReady: isPreloadMapReady,
      preloadingSceneIndex,
      preloadedSceneIndex,
      pendingPreloadSceneIndex,
    }),
    getCurrentScene: () => storyScenes[currentSceneIndex],
    goToScene,
    setAutoplay,
  };

  function initMap() {
    const firstScene = storyScenes[0];

    map = new maplibregl.Map({
      container: "map",
      style: OPENFREEMAP_STYLE_URL,
      center: firstScene.center,
      zoom: firstScene.zoom,
      pitch: firstScene.pitch,
      bearing: firstScene.bearing,
      maxPitch: 75,
      canvasContextAttributes: { antialias: true },
    });

    // 著作権表示はMapLibreの既定表示を維持し、操作用のナビゲーションだけ追加する。
    map.addControl(
      new maplibregl.NavigationControl({ visualizePitch: true }),
      "top-right",
    );

    map.on("load", () => {
      add3DBuildingsLayer();
      addRouteLayers();
      addSceneMarkers();
      goToScene(0);
    });

    map.on("error", (event) => {
      console.warn("MapLibre error:", event && event.error);
    });

    initPreloadMap();
  }

  function bindControls() {
    elements.prevButton.addEventListener("click", () => {
      goToScene(currentSceneIndex - 1);
    });

    elements.nextButton.addEventListener("click", () => {
      goToScene(currentSceneIndex + 1);
    });

    elements.playButton.addEventListener("click", () => {
      setAutoplay(!isAutoplaying);
    });
  }

  function initPreloadMap() {
    const preloadContainer = document.getElementById(PRELOAD_MAP_CONTAINER_ID);

    if (!preloadContainer || preloadMap) {
      return;
    }

    const firstScene = storyScenes[0];

    try {
      preloadMap = new maplibregl.Map({
        container: preloadContainer,
        style: OPENFREEMAP_STYLE_URL,
        center: firstScene.center,
        zoom: firstScene.zoom,
        pitch: firstScene.pitch,
        bearing: firstScene.bearing,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        maxPitch: 75,
        canvasContextAttributes: { antialias: true },
      });

      preloadMap.on("load", () => {
        isPreloadMapReady = true;
        add3DBuildingsLayer(preloadMap);

        if (pendingPreloadSceneIndex !== null) {
          const sceneIndex = pendingPreloadSceneIndex;
          pendingPreloadSceneIndex = null;
          preloadScene(sceneIndex);
        }
      });

      preloadMap.on("error", (event) => {
        console.warn("Scene preload map error:", event && event.error);
      });
    } catch (error) {
      preloadMap = null;
      isPreloadMapReady = false;
      console.warn("Scene preload map could not be initialized:", error);
    }
  }

  function add3DBuildingsLayer(targetMap = map) {
    if (!targetMap || targetMap.getLayer(BUILDING_LAYER_ID)) {
      return;
    }

    const labelLayerId = findFirstLabelLayerId(targetMap);
    const buildingHeight = [
      "to-number",
      ["get", "render_height"],
      ["get", "height"],
      24,
    ];
    const buildingBase = [
      "to-number",
      ["get", "render_min_height"],
      ["get", "min_height"],
      0,
    ];

    try {
      if (!targetMap.getSource(BUILDING_SOURCE_ID)) {
        targetMap.addSource(BUILDING_SOURCE_ID, {
          type: "vector",
          url: OPENFREEMAP_VECTOR_SOURCE_URL,
        });
      }

      targetMap.addLayer(
        {
          id: BUILDING_LAYER_ID,
          type: "fill-extrusion",
          source: BUILDING_SOURCE_ID,
          "source-layer": "building",
          minzoom: 13.5,
          filter: ["!=", ["get", "hide_3d"], true],
          paint: {
            // render_heightがない建物でも、固定値24mで立体表現を残す。
            "fill-extrusion-height": [
              "interpolate",
              ["linear"],
              ["zoom"],
              13.5,
              0,
              15,
              buildingHeight,
            ],
            "fill-extrusion-base": [
              "case",
              [">=", ["zoom"], 15],
              buildingBase,
              0,
            ],
            "fill-extrusion-color": [
              "interpolate",
              ["linear"],
              buildingHeight,
              0,
              "#c8d8ef",
              80,
              "#4ea3ff",
              240,
              "#8fe0ff",
            ],
            "fill-extrusion-opacity": 0.78,
          },
        },
        labelLayerId,
      );
    } catch (error) {
      console.warn("3D building layer could not be added:", error);
    }
  }

  function findFirstLabelLayerId(targetMap = map) {
    const layers = targetMap.getStyle().layers || [];

    // ラベルの下に建物を差し込むと、文字と地物の可読性が安定する。
    for (let i = 0; i < layers.length; i += 1) {
      const layer = layers[i];
      if (layer.type === "symbol" && layer.layout && layer.layout["text-field"]) {
        return layer.id;
      }
    }

    return undefined;
  }

  function goToScene(requestedIndex) {
    const nextIndex = normalizeSceneIndex(requestedIndex);
    const scene = storyScenes[nextIndex];
    const sceneToken = activeSceneToken + 1;

    activeSceneToken = sceneToken;
    currentSceneIndex = nextIndex;
    clearAutoplayTimer();
    stopOrbit();
    clearCameraWaitTimers();
    cancelPreloadWait();
    closePopup();
    updatePanel(scene);
    updateSceneMarkers(scene);
    updateRouteProgress(scene);

    const finalCamera = getFinalCamera(scene, nextIndex);
    const finishScene = createSceneArrivalHandler(scene, sceneToken);

    if (isCameraAlreadyAtScene(finalCamera)) {
      window.requestAnimationFrame(finishScene);
      return;
    }

    runCameraSequence(getCameraSequence(scene, nextIndex), sceneToken, finishScene);
  }

  function createSceneArrivalHandler(scene, sceneToken) {
    let hasRun = false;

    return function finishScene() {
      if (hasRun || sceneToken !== activeSceneToken) {
        return;
      }

      hasRun = true;
      showPopup(scene);
      startOrbit(scene, sceneToken);
    };
  }

  function startOrbit(scene, sceneToken) {
    const profile = getCameraProfile(scene);
    const startBearing = map.getBearing();
    const orbitDegrees =
      Math.max(Math.abs(Number(scene.orbitDegrees) || 0), profile.orbitMinDegrees || 60) *
      getOrbitDirection(scene, currentSceneIndex);
    const orbitDuration = clamp(
      Math.max(Number(scene.orbitDuration) || 8000, profile.orbitMinDuration || 8000),
      profile.orbitMinDuration || 1200,
      profile.orbitMaxDuration || 20000,
    );
    const lockedCenter = map.getCenter();
    const lockedZoom = map.getZoom();
    const lockedPitch = normalizePitch(scene.pitch);

    // Orbit中は中心・ズーム・pitchを固定し、bearingだけを滑らかに変える。
    map.easeTo({
      center: lockedCenter,
      zoom: lockedZoom,
      pitch: lockedPitch,
      bearing: startBearing + orbitDegrees,
      duration: orbitDuration,
      easing: easeInOutSine,
      essential: true,
    });

    preloadNextScene(currentSceneIndex);

    orbitTimerId = window.setTimeout(() => {
      if (sceneToken !== activeSceneToken) {
        return;
      }

      orbitTimerId = null;

      if (profile.pullBackAfterOrbit) {
        runClimaxPullBack(scene, sceneToken, () => {
          if (isAutoplaying) {
            scheduleNextScene(sceneToken);
          }
        });
        return;
      }

      if (isAutoplaying) {
        scheduleNextScene(sceneToken);
      }
    }, orbitDuration + 80);
  }

  function runCameraSequence(sequence, sceneToken, onComplete) {
    const steps = sequence.slice();

    function runNextStep() {
      if (sceneToken !== activeSceneToken) {
        return;
      }

      const step = steps.shift();

      if (!step) {
        onComplete();
        return;
      }

      const waitAfterMove = step.waitAfterMove || 0;
      const cameraStep = { ...step };
      delete cameraStep.waitAfterMove;

      map.once("moveend", () => {
        waitForMapTiles(sceneToken, waitAfterMove, () => {
          window.requestAnimationFrame(runNextStep);
        });
      });

      map.flyTo(cameraStep);
    }

    runNextStep();
  }

  function waitForMapTiles(sceneToken, maxWaitMs, onReady) {
    if (sceneToken !== activeSceneToken) {
      return;
    }

    if (!maxWaitMs || !map || !map.once) {
      window.requestAnimationFrame(() => {
        if (sceneToken === activeSceneToken) {
          onReady();
        }
      });
      return;
    }

    if (map.areTilesLoaded && map.areTilesLoaded()) {
      window.requestAnimationFrame(() => {
        if (sceneToken === activeSceneToken) {
          onReady();
        }
      });
      return;
    }

    let hasFinished = false;
    let waitTimerId = null;

    function finishWait(status) {
      if (hasFinished || sceneToken !== activeSceneToken) {
        return;
      }

      hasFinished = true;

      if (waitTimerId !== null) {
        window.clearTimeout(waitTimerId);
        cameraWaitTimerIds.delete(waitTimerId);
        waitTimerId = null;
      }

      if (status === "timeout") {
        console.debug("Camera tile wait timeout");
      }

      onReady();
    }

    waitTimerId = window.setTimeout(() => {
      finishWait("timeout");
    }, maxWaitMs);
    cameraWaitTimerIds.add(waitTimerId);

    map.once("idle", () => {
      finishWait("idle");
    });
  }

  function getCameraSequence(scene, sceneIndex) {
    const profile = getCameraProfile(scene);
    const finalCamera = getFinalCamera(scene, sceneIndex);
    const distanceKm = getDistanceFromCurrentCamera(finalCamera.center);
    const finalWait = getFinalCameraWait(scene);

    if (!profile.twoStage) {
      const finalStep = {
        ...finalCamera,
        duration: getDistanceAdjustedDuration(
          profile.duration,
          distanceKm,
          profile.duration,
          7600,
        ),
        curve: profile.curve,
        easing: easeInOutCubic,
        essential: true,
        waitAfterMove: finalWait,
      };

      if (shouldUseWideApproach(scene, distanceKm, finalCamera)) {
        return [
          {
            ...getWideApproachCamera(finalCamera, sceneIndex),
            duration: getDistanceAdjustedDuration(3200, distanceKm, 3200, 4300),
            curve: profile.curve,
            easing: easeInOutCubic,
            essential: true,
            waitAfterMove: CAMERA_WAIT_APPROACH_MS,
          },
          finalStep,
        ];
      }

      return [
        finalStep,
      ];
    }

    return [
      {
        center: scene.center,
        zoom: getApproachZoom(scene),
        pitch: normalizePitch(Math.min(finalCamera.pitch, 58)),
        bearing: finalCamera.bearing - getApproachBearingOffset(sceneIndex),
        duration: getDistanceAdjustedDuration(
          profile.approachDuration,
          distanceKm,
          profile.approachDuration,
          scene.type === "climax" ? 5200 : 4400,
        ),
        curve: profile.curve,
        easing: easeInOutCubic,
        essential: true,
        waitAfterMove: CAMERA_WAIT_APPROACH_MS,
      },
      {
        ...finalCamera,
        duration: getDistanceAdjustedDuration(
          profile.finalDuration,
          distanceKm,
          profile.finalDuration,
          scene.type === "climax" ? 6200 : 4700,
        ),
        curve: profile.curve,
        easing: easeOutQuart,
        essential: true,
        waitAfterMove: finalWait,
      },
    ];
  }

  function getFinalCamera(scene, sceneIndex) {
    const profile = getCameraProfile(scene);
    const routeOverviewCamera = getRouteOverviewCamera(scene);
    const finalBearing = normalizeBearing(
      (Number(scene.bearing) || 0) + getSceneBearingOffset(scene, sceneIndex),
    );

    return {
      center: routeOverviewCamera ? routeOverviewCamera.center : scene.center,
      zoom: routeOverviewCamera ? routeOverviewCamera.zoom : normalizeZoom(scene, profile),
      pitch: normalizePitch(scene.pitch),
      bearing: finalBearing,
    };
  }

  function getCameraProfile(scene) {
    return CAMERA_PROFILES[scene.type] || CAMERA_PROFILES.match;
  }

  function getFinalCameraWait(scene) {
    if (["match", "climax"].includes(scene.type)) {
      return CAMERA_WAIT_FINAL_MS;
    }

    return CAMERA_WAIT_WIDE_MS;
  }

  function shouldUseWideApproach(scene, distanceKm, finalCamera) {
    if (["match", "climax"].includes(scene.type)) {
      return false;
    }

    const zoom = Number(finalCamera.zoom) || 0;
    return distanceKm >= 2500 && zoom >= 3.1;
  }

  function getWideApproachCamera(finalCamera, sceneIndex) {
    const finalZoom = Number(finalCamera.zoom) || 4;

    return {
      center: finalCamera.center,
      zoom: clamp(finalZoom - 1.4, 2.2, 3.6),
      pitch: normalizePitch(Math.min(finalCamera.pitch, 56)),
      bearing: normalizeBearing(finalCamera.bearing - getApproachBearingOffset(sceneIndex) * 0.5),
    };
  }

  function getDistanceFromCurrentCamera(targetCenter) {
    if (!map) {
      return 0;
    }

    return getDistanceKm(map.getCenter(), targetCenter);
  }

  function getDistanceAdjustedDuration(baseDuration, distanceKm, minDuration, maxDuration) {
    let extraDuration = 0;

    if (distanceKm >= 8000) {
      extraDuration = 1600;
    } else if (distanceKm >= 4000) {
      extraDuration = 1100;
    } else if (distanceKm >= 1500) {
      extraDuration = 650;
    } else if (distanceKm >= 500) {
      extraDuration = 300;
    }

    return clamp(baseDuration + extraDuration, minDuration, maxDuration);
  }

  function getDistanceKm(startCenter, endCenter) {
    const start = getLngLatLike(startCenter);
    const end = getLngLatLike(endCenter);

    if (!start || !end) {
      return 0;
    }

    const earthRadiusKm = 6371;
    const deltaLat = degreesToRadians(end.lat - start.lat);
    const deltaLng = degreesToRadians(end.lng - start.lng);
    const startLat = degreesToRadians(start.lat);
    const endLat = degreesToRadians(end.lat);
    const a =
      Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
      Math.cos(startLat) *
        Math.cos(endLat) *
        Math.sin(deltaLng / 2) *
        Math.sin(deltaLng / 2);

    return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function getLngLatLike(value) {
    if (!value) {
      return null;
    }

    if (Array.isArray(value)) {
      return {
        lng: Number(value[0]),
        lat: Number(value[1]),
      };
    }

    return {
      lng: Number(value.lng),
      lat: Number(value.lat),
    };
  }

  function getApproachZoom(scene) {
    if (scene.type === "climax") {
      return clamp((Number(scene.zoom) || 15) - 5.7, 8.2, 10.2);
    }

    return clamp((Number(scene.zoom) || 15) - 5.4, 8, 10.4);
  }

  function getApproachBearingOffset(sceneIndex) {
    return sceneIndex % 2 === 0 ? 28 : -28;
  }

  function getSceneBearingOffset(scene, sceneIndex) {
    if (!["match", "climax"].includes(scene.type)) {
      return 0;
    }

    const previousScene = storyScenes[sceneIndex - 1];
    const sameVenue =
      previousScene &&
      previousScene.venue &&
      scene.venue &&
      previousScene.venue === scene.venue;

    if (!sameVenue) {
      return 0;
    }

    return sceneIndex % 2 === 0 ? 18 : -18;
  }

  function getOrbitDirection(scene, sceneIndex) {
    if (scene.type === "special") {
      return -1;
    }

    if (scene.type === "climax") {
      return 1;
    }

    return sceneIndex % 2 === 0 ? 1 : -1;
  }

  function normalizePitch(value) {
    return clamp(Number(value) || 58, 55, 60);
  }

  function normalizeZoom(scene, profile) {
    const zoom = Number(scene.zoom) || 4;

    if (profile.wideScene) {
      return Math.min(zoom, scene.type === "worldcup" ? 6.5 : 4.5);
    }

    if (scene.type === "special") {
      return Math.min(zoom, 5.2);
    }

    if (["match", "climax"].includes(scene.type)) {
      return clamp(zoom, 14.5, scene.type === "climax" ? 15.8 : 16);
    }

    return zoom;
  }

  function runClimaxPullBack(scene, sceneToken, onComplete) {
    if (sceneToken !== activeSceneToken) {
      return;
    }

    const pullBackZoom = clamp((Number(scene.zoom) || 15.8) - 1.35, 13.8, 14.6);

    map.once("moveend", () => {
      if (sceneToken === activeSceneToken) {
        onComplete();
      }
    });

    map.easeTo({
      center: scene.center,
      zoom: pullBackZoom,
      pitch: normalizePitch(57),
      bearing: map.getBearing() + 18,
      duration: 2400,
      easing: easeInOutSine,
      essential: true,
    });
  }

  function getRouteOverviewCamera(scene) {
    if (scene.type !== "summary" || routeScenes.length < 2 || !map.cameraForBounds) {
      return null;
    }

    const bounds = getRouteBounds();
    const camera = map.cameraForBounds(bounds, {
      maxZoom: 4.2,
      padding: {
        top: 80,
        right: 80,
        bottom: 80,
        left: window.innerWidth <= 700 ? 80 : 460,
      },
    });

    if (!camera || !camera.center || typeof camera.zoom !== "number") {
      return null;
    }

    return {
      center: camera.center,
      zoom: camera.zoom,
    };
  }

  function preloadNextScene(currentIndex) {
    const nextSceneIndex = currentIndex + 1;

    if (nextSceneIndex >= storyScenes.length) {
      pendingPreloadSceneIndex = null;
      return;
    }

    preloadScene(nextSceneIndex);
  }

  function preloadScene(sceneIndex) {
    const scene = storyScenes[sceneIndex];

    if (!scene) {
      return;
    }

    if (!preloadMap) {
      pendingPreloadSceneIndex = sceneIndex;
      initPreloadMap();
      console.debug("Scene preload queued:", scene.id);
      return;
    }

    if (!isPreloadMapReady) {
      pendingPreloadSceneIndex = sceneIndex;
      console.debug("Scene preload queued until map is ready:", scene.id);
      return;
    }

    if (
      preloadedSceneIndex === sceneIndex &&
      (!preloadMap.areTilesLoaded || preloadMap.areTilesLoaded())
    ) {
      console.debug("Scene already preloaded:", scene.id);
      return;
    }

    const preloadToken = preloadRequestToken + 1;
    const camera = getPreloadCamera(scene);
    let hasFinished = false;

    preloadRequestToken = preloadToken;
    preloadingSceneIndex = sceneIndex;
    clearPreloadTimeout();
    console.debug("Scene preload start:", scene.id);

    function finishPreload(status, error) {
      if (hasFinished || preloadToken !== preloadRequestToken) {
        return;
      }

      hasFinished = true;
      clearPreloadTimeout();
      preloadingSceneIndex = null;

      if (status === "complete" || status === "idle") {
        preloadedSceneIndex = sceneIndex;
        console.debug("Scene preload complete:", scene.id);
        return;
      }

      if (status === "timeout") {
        console.warn("Scene preload timeout:", scene.id);
        return;
      }

      console.warn("Scene preload failed:", scene.id, error || "");
    }

    preloadTimeoutId = window.setTimeout(() => {
      finishPreload("timeout");
    }, PRELOAD_TIMEOUT_MS);

    preloadMap.once("idle", () => {
      const tilesLoaded =
        !preloadMap.areTilesLoaded || preloadMap.areTilesLoaded();
      finishPreload(tilesLoaded ? "complete" : "idle");
    });

    try {
      preloadMap.jumpTo(camera);

      window.requestAnimationFrame(() => {
        if (
          preloadToken === preloadRequestToken &&
          preloadMap.areTilesLoaded &&
          preloadMap.areTilesLoaded()
        ) {
          finishPreload("complete");
        }
      });
    } catch (error) {
      finishPreload("failed", error);
    }
  }

  function getPreloadCamera(scene) {
    return {
      center: scene.center,
      zoom: Number(scene.zoom) || 4,
      pitch: normalizePitch(scene.pitch),
      bearing: Number(scene.bearing) || 0,
    };
  }

  function cancelPreloadWait() {
    preloadRequestToken += 1;
    preloadingSceneIndex = null;
    pendingPreloadSceneIndex = null;
    clearPreloadTimeout();
  }

  function clearPreloadTimeout() {
    if (preloadTimeoutId !== null) {
      window.clearTimeout(preloadTimeoutId);
      preloadTimeoutId = null;
    }
  }

  function scheduleNextScene(sceneToken) {
    clearAutoplayTimer();

    autoplayTimerId = window.setTimeout(() => {
      if (!isAutoplaying || sceneToken !== activeSceneToken) {
        return;
      }

      goToScene(currentSceneIndex + 1);
    }, AUTOPLAY_PAUSE_AFTER_ORBIT);
  }

  function setAutoplay(enabled) {
    isAutoplaying = enabled;
    updatePlayButton();
    clearAutoplayTimer();

    if (isAutoplaying) {
      goToScene(currentSceneIndex);
      return;
    }

    stopOrbit();
  }

  function updatePlayButton() {
    elements.playButton.textContent = isAutoplaying ? "停止" : "再生";
    elements.playButton.setAttribute("aria-pressed", String(isAutoplaying));
  }

  function updatePanel(scene) {
    const sceneType = getSceneTypeLabel(scene);
    const progressPercent =
      storyScenes.length > 1
        ? Math.round((currentSceneIndex / (storyScenes.length - 1)) * 100)
        : 100;
    const badgeText = getSceneBadgeText(scene);

    elements.title.textContent = scene.title || "";
    elements.subtitle.textContent = scene.subtitle || "";
    elements.description.textContent = scene.description || "";
    elements.counter.textContent = `Scene ${padSceneNumber(currentSceneIndex + 1)} / ${padSceneNumber(storyScenes.length)}`;
    elements.type.textContent = sceneType;
    elements.progressValue.textContent = `${progressPercent}%`;
    elements.progressBar.style.width = `${progressPercent}%`;
    elements.badge.textContent = badgeText;
    elements.badge.hidden = !badgeText;
    elements.panel.classList.toggle("is-highlight", Boolean(scene.highlight));
    elements.panel.classList.toggle("is-forfeit", scene.specialStyle === "forfeit");
    elements.panel.classList.toggle("is-qualification", scene.specialStyle === "qualification");
    elements.panel.classList.toggle("is-worldcup", scene.type === "worldcup");
    updatePanelStateClasses(scene);
    renderSceneDetails(scene);
  }

  function updatePanelStateClasses(scene) {
    PANEL_TYPE_CLASSES.forEach((type) => {
      elements.panel.classList.toggle(`is-${type}`, scene.type === type);
    });

    PANEL_RESULT_CLASSES.forEach((result) => {
      elements.panel.classList.toggle(`is-result-${result}`, scene.result === result);
    });
  }

  function showPopup(scene) {
    if (!shouldShowPopup(scene)) {
      return;
    }

    const popupContent = document.createElement("div");
    const lines = getPopupLines(scene);

    lines.forEach((line, index) => {
      const text = document.createElement("p");
      text.className = index === 0 ? "popup-title" : "popup-subtitle";
      text.textContent = line;
      popupContent.append(text);
    });

    currentPopup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      className: getPopupClassName(scene),
      maxWidth: "280px",
      offset: 18,
    })
      .setLngLat(scene.center)
      .setDOMContent(popupContent)
      .addTo(map);
  }

  function addRouteLayers() {
    if (routeScenes.length < 2 || map.getSource(ROUTE_SOURCE_ID)) {
      return;
    }

    const labelLayerId = findFirstLabelLayerId();

    map.addSource(ROUTE_SOURCE_ID, {
      type: "geojson",
      data: createRouteFeature(routeScenes),
    });

    map.addSource(ROUTE_PROGRESS_SOURCE_ID, {
      type: "geojson",
      data: createRouteFeature([]),
    });

    map.addLayer(
      {
        id: ROUTE_LAYER_ID,
        type: "line",
        source: ROUTE_SOURCE_ID,
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#38bdf8",
          "line-width": 3.5,
          "line-opacity": 0.32,
          "line-blur": 0.4,
        },
      },
      labelLayerId,
    );

    map.addLayer(
      {
        id: ROUTE_PROGRESS_LAYER_ID,
        type: "line",
        source: ROUTE_PROGRESS_SOURCE_ID,
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#38bdf8",
          "line-width": 5.5,
          "line-opacity": 0.9,
          "line-blur": 0.25,
        },
      },
      labelLayerId,
    );
  }

  function addSceneMarkers() {
    storyScenes.forEach((scene) => {
      if (!shouldShowSceneMarker(scene) || sceneMarkers.has(scene.id)) {
        return;
      }

      const venueKey = getVenueKey(scene);
      let markerEntry = venueMarkers.get(venueKey);

      if (!markerEntry) {
        markerEntry = createVenueMarker(scene);
        venueMarkers.set(venueKey, markerEntry);
      } else {
        markerEntry.baseKind = getHighestPriorityMarkerKind(
          markerEntry.baseKind,
          getMarkerKind(scene),
        );
        applyMarkerKind(markerEntry, markerEntry.baseKind);
      }

      markerEntry.scenes.push(scene);
      sceneMarkers.set(scene.id, markerEntry);
    });
  }

  function updateSceneMarkers(scene) {
    venueMarkers.forEach((markerEntry) => {
      const { element } = markerEntry;
      element.classList.remove("is-current", "is-current-qualification");
      applyMarkerKind(markerEntry, markerEntry.baseKind);
    });

    const markerEntry = sceneMarkers.get(scene.id);

    if (!markerEntry) {
      return;
    }

    markerEntry.element.classList.add("is-current");
    applyMarkerKind(markerEntry, getMarkerKind(scene));

    if (scene.specialStyle === "qualification") {
      markerEntry.element.classList.add("is-current-qualification");
    }
  }

  function shouldShowSceneMarker(scene) {
    return (
      Array.isArray(scene.center) &&
      scene.center.length === 2 &&
      isRouteScene(scene)
    );
  }

  function updateRouteProgress(scene) {
    const source = map.getSource(ROUTE_PROGRESS_SOURCE_ID);

    if (!source) {
      return;
    }

    if (scene.type === "summary") {
      source.setData(createRouteFeature(routeScenes));
      setRouteProgressStyle(false);
      return;
    }

    const routeIndex = routeScenes.findIndex((routeScene) => routeScene.id === scene.id);

    if (routeIndex < 0) {
      source.setData(createRouteFeature([]));
      setRouteProgressStyle(false);
      return;
    }

    source.setData(createRouteFeature(routeScenes.slice(0, routeIndex + 1)));
    setRouteProgressStyle(scene.specialStyle === "qualification");
  }

  function setRouteProgressStyle(isQualificationScene) {
    if (!map.getLayer(ROUTE_PROGRESS_LAYER_ID)) {
      return;
    }

    map.setPaintProperty(
      ROUTE_PROGRESS_LAYER_ID,
      "line-color",
      isQualificationScene ? "#facc15" : "#38bdf8",
    );
    map.setPaintProperty(
      ROUTE_PROGRESS_LAYER_ID,
      "line-width",
      isQualificationScene ? 7 : 5,
    );
    map.setPaintProperty(
      ROUTE_PROGRESS_LAYER_ID,
      "line-opacity",
      isQualificationScene ? 1 : 0.9,
    );
  }

  function createVenueMarker(scene) {
    const markerElement = document.createElement("button");
    const markerKind = getMarkerKind(scene);
    let markerEntry;

    markerElement.type = "button";
    markerElement.className = "story-marker";
    markerElement.setAttribute("aria-label", scene.venue || scene.title);

    const marker = new maplibregl.Marker({
      element: markerElement,
      anchor: "center",
    })
      .setLngLat(scene.center)
      .addTo(map);

    markerElement.addEventListener("click", () => {
      closePopup();
      currentPopup = createMatchPopup(getLatestMarkerScene(markerEntry.scenes))
        .setLngLat(scene.center)
        .addTo(map);
    });

    markerEntry = {
      element: markerElement,
      marker,
      kind: markerKind,
      baseKind: markerKind,
      scenes: [],
    };

    applyMarkerKind(markerEntry, markerKind);

    return markerEntry;
  }

  function createMatchPopup(scene) {
    const popupContent = document.createElement("div");
    getPopupLines(scene).forEach((line, index) => {
      const text = document.createElement("p");
      text.className = index === 0 ? "popup-title" : "popup-subtitle";
      text.textContent = line;
      popupContent.append(text);
    });

    return new maplibregl.Popup({
      closeButton: true,
      closeOnClick: true,
      className: getPopupClassName(scene),
      maxWidth: "300px",
      offset: 18,
    }).setDOMContent(popupContent);
  }

  function getLatestMarkerScene(scenes) {
    return scenes[scenes.length - 1];
  }

  function createRouteFeature(scenes) {
    if (scenes.length < 2) {
      return {
        type: "FeatureCollection",
        features: [],
      };
    }

    return {
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: scenes.map((scene) => scene.center),
      },
    };
  }

  function getRouteBounds() {
    const bounds = new maplibregl.LngLatBounds(routeScenes[0].center, routeScenes[0].center);
    routeScenes.slice(1).forEach((scene) => {
      bounds.extend(scene.center);
    });
    return bounds;
  }

  function isRouteScene(scene) {
    return ["match", "climax", "special"].includes(scene.type);
  }

  function getVenueKey(scene) {
    return `${scene.center[0].toFixed(4)},${scene.center[1].toFixed(4)}`;
  }

  function getMarkerKind(scene) {
    if (scene.specialStyle === "qualification") {
      return "qualification";
    }

    if (scene.specialStyle === "forfeit" || scene.type === "special") {
      return "special";
    }

    if (scene.result === "win") {
      return "win";
    }

    if (scene.result === "draw") {
      return "draw";
    }

    if (scene.result === "loss") {
      return "loss";
    }

    return "default";
  }

  function applyMarkerKind(markerEntry, markerKind) {
    markerEntry.kind = markerKind;
    markerEntry.element.classList.remove(
      "story-marker--default",
      "story-marker--win",
      "story-marker--draw",
      "story-marker--loss",
      "story-marker--special",
      "story-marker--qualification",
    );
    markerEntry.element.classList.add(`story-marker--${markerKind}`);
  }

  function getHighestPriorityMarkerKind(currentKind, nextKind) {
    const priority = {
      default: 0,
      win: 1,
      draw: 2,
      loss: 3,
      special: 4,
      qualification: 5,
    };

    return priority[nextKind] > priority[currentKind] ? nextKind : currentKind;
  }

  function renderSceneDetails(scene) {
    clearNode(elements.details);

    if (isMatchLikeScene(scene) || scene.type === "special") {
      renderMatchDetails(scene);
    } else if (scene.type === "worldcup") {
      renderWorldCupDetails(scene);
    } else if (scene.type === "history" && Array.isArray(scene.history)) {
      renderHistoryDetails(scene.history);
    } else if (scene.type === "summary" && scene.stats) {
      renderSummaryDetails(scene.stats);
    }

    elements.details.hidden = elements.details.children.length === 0;
  }

  function renderMatchDetails(scene) {
    if (scene.specialStyle === "qualification") {
      elements.details.append(createQualificationCopy());
    }

    if (scene.score) {
      elements.details.append(createScoreBlock(scene));
    }

    const metaGrid = document.createElement("div");
    metaGrid.className = "scene-info-grid";
    appendInfoItem(metaGrid, "日付", scene.date);
    appendInfoItem(metaGrid, "ラウンド", scene.phase);

    if (scene.type !== "special") {
      appendInfoItem(metaGrid, "会場", scene.venue);
      appendInfoItem(metaGrid, "都市・国", formatPlace(scene));
      appendInfoItem(metaGrid, "ホーム/Away", formatHomeAway(scene.homeAway));
    }

    if (metaGrid.children.length) {
      elements.details.append(metaGrid);
    }

    if (scene.type === "special") {
      return;
    }

    if (scene.specialStyle === "qualification") {
      elements.details.append(createQualificationMomentBlock(scene));
    }

    if (Array.isArray(scene.scorers) && scene.scorers.length) {
      const list = document.createElement("ul");
      list.className = "scorer-list";
      if (scene.specialStyle === "qualification") {
        list.classList.add("scorer-list--highlight");
      }

      scene.scorers.forEach((scorer) => {
        list.append(createScorerItem(parseScorer(scorer)));
      });

      elements.details.append(createDetailBlock("得点者", list));
    } else if (isMatchLikeScene(scene)) {
      elements.details.append(createDetailBlock("得点者", "得点者なし"));
    }
  }

  function renderHistoryDetails(history) {
    const list = document.createElement("ul");
    list.className = "history-list";

    history.forEach((entry) => {
      const item = document.createElement("li");
      const year = document.createElement("span");
      const detail = document.createElement("span");

      year.className = "history-year";
      year.textContent = entry.year;
      detail.textContent = `${entry.host} / ${entry.result}`;
      item.append(year, detail);
      list.append(item);
    });

    elements.details.append(createDetailBlock("World Cup History", list));
  }

  function renderWorldCupDetails(scene) {
    const grid = document.createElement("div");
    grid.className = "scene-info-grid scene-info-grid--worldcup";
    appendInfoItem(grid, "開催国", scene.host);
    appendInfoItem(grid, "日本代表の成績", scene.resultText);

    if (grid.children.length) {
      elements.details.append(grid);
    }
  }

  function renderSummaryDetails(stats) {
    if (stats.secondRound) {
      elements.details.append(
        createStatCard(
          "2次予選成績",
          stats.secondRound.record,
          `${stats.secondRound.goalsFor}得点 / ${stats.secondRound.goalsAgainst}失点`,
        ),
      );
    }

    if (stats.finalRound) {
      elements.details.append(
        createStatCard(
          "最終予選成績",
          stats.finalRound.record,
          `勝点${stats.finalRound.points} / ${stats.finalRound.goalsFor}得点 / ${stats.finalRound.goalsAgainst}失点`,
        ),
      );
    }
  }

  function createScoreBlock(scene) {
    const block = document.createElement("div");
    const label = document.createElement("p");
    const score = document.createElement("p");
    const meta = document.createElement("p");

    block.className = "score-block";
    if (scene.specialStyle === "qualification") {
      block.classList.add("score-block--qualification");
    } else if (scene.specialStyle === "forfeit") {
      block.classList.add("score-block--special");
    } else if (scene.result) {
      block.classList.add(`score-block--${scene.result}`);
    }

    label.className = "score-block__label";
    label.textContent =
      scene.specialStyle === "qualification"
        ? "WORLD CUP QUALIFIED"
        : scene.specialStyle === "forfeit"
          ? "試合不開催"
          : "Score";
    score.className = "score-block__score";
    score.textContent = scene.score;

    block.append(label, score);

    if (scene.specialStyle === "qualification") {
      meta.className = "score-block__meta";
      meta.textContent = [formatDisplayDate(scene.date), scene.venue]
        .filter(Boolean)
        .join(" / ");
      block.append(meta);
    }

    return block;
  }

  function createQualificationCopy() {
    const block = document.createElement("div");
    const headline = document.createElement("p");
    const body = document.createElement("p");

    block.className = "qualification-copy";
    headline.className = "qualification-copy__headline";
    headline.textContent = "ついに、その瞬間へ。";
    body.className = "qualification-copy__body";
    body.textContent = "日本代表、8大会連続のワールドカップ出場決定。";
    block.append(headline, body);

    return block;
  }

  function createQualificationMomentBlock(scene) {
    const block = document.createElement("div");
    const label = document.createElement("p");
    const list = document.createElement("div");

    block.className = "qualification-moment";
    label.className = "qualification-moment__label";
    label.textContent = "QUALIFICATION MOMENT";
    list.className = "qualification-moment__list";

    scene.scorers.forEach((scorer, index) => {
      const parsed = parseScorer(scorer);
      const item = document.createElement("div");
      const time = document.createElement("span");
      const text = document.createElement("div");
      const name = document.createElement("p");
      const note = document.createElement("p");

      item.className = "qualification-moment__item";
      time.className = "qualification-moment__time";
      time.textContent = parsed.time;
      text.className = "qualification-moment__text";
      name.className = "qualification-moment__name";
      name.textContent = parsed.name;
      note.className = "qualification-moment__note";
      note.textContent =
        index === 0
          ? "均衡を破る先制点"
          : "出場決定を引き寄せる追加点";
      text.append(name, note);
      item.append(time, text);
      list.append(item);
    });

    block.append(label, list);

    return block;
  }

  function createScorerItem(scorer) {
    const item = document.createElement("li");
    const time = document.createElement("span");
    const body = document.createElement("div");
    const name = document.createElement("p");
    const note = document.createElement("p");
    const tag = document.createElement("span");

    item.className = `scorer-item scorer-item--${scorer.kind}`;
    time.className = "scorer-item__time";
    time.textContent = scorer.time;
    body.className = "scorer-item__body";
    name.className = "scorer-item__name";
    name.textContent = scorer.name;

    body.append(name);

    if (scorer.note) {
      note.className = "scorer-item__note";
      note.textContent = scorer.note;
      body.append(note);
    }

    if (scorer.label) {
      tag.className = "scorer-item__tag";
      tag.textContent = scorer.label;
      body.append(tag);
    }

    item.append(time, body);

    return item;
  }

  function parseScorer(rawScorer) {
    const rawText = String(rawScorer || "").trim();
    const match = rawText.match(/^(\d+(?:\+\d+)?')\s*(.+)$/);
    const time = match ? match[1] : "";
    let name = match ? match[2] : rawText;
    let note = "";
    let kind = "japan";
    let label = "";
    const noteMatch = name.match(/（([^）]+)）$/);

    if (noteMatch) {
      note = noteMatch[1];
      name = name.replace(/（[^）]+）$/, "").trim();
    }

    const isOwnGoal = name.includes("オウンゴール");

    if (note.includes("日本側失点")) {
      kind = "opponent";
      label = "失点";
    } else if (note && !note.includes("日本側得点")) {
      kind = "opponent";
      label = "相手得点";
    } else if (isOwnGoal) {
      kind = "own-goal";
      label = note.includes("日本側得点") ? "オウンゴール" : "Own Goal";
    }

    if (!label && isOwnGoal) {
      label = "オウンゴール";
    }

    return {
      time,
      name,
      note,
      kind,
      label,
    };
  }

  function appendInfoItem(container, labelText, valueText) {
    if (!valueText) {
      return;
    }

    const item = document.createElement("div");
    const label = document.createElement("p");
    const value = document.createElement("p");

    item.className = "scene-info-item";
    label.className = "scene-info-label";
    label.textContent = labelText;
    value.className = "scene-info-value";
    value.textContent = valueText;
    item.append(label, value);
    container.append(item);
  }

  function createStatCard(labelText, valueText, detailText) {
    const card = document.createElement("div");
    const label = document.createElement("p");
    const value = document.createElement("p");
    const detail = document.createElement("p");

    card.className = "stat-card";
    label.className = "stat-card__label";
    label.textContent = labelText;
    value.className = "stat-card__value";
    value.textContent = valueText;
    detail.className = "stat-card__detail";
    detail.textContent = detailText;
    card.append(label, value, detail);

    return card;
  }

  function createDetailBlock(labelText, content) {
    const block = document.createElement("div");
    const label = document.createElement("p");

    block.className = "scene-detail-block";
    label.className = "scene-detail-label";
    label.textContent = labelText;
    block.append(label);

    if (typeof content === "string") {
      const text = document.createElement("p");
      text.className = "scene-detail-text";
      text.textContent = content;
      block.append(text);
    } else {
      block.append(content);
    }

    return block;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function isMatchLikeScene(scene) {
    return scene.type === "match" || scene.type === "climax";
  }

  function formatPlace(scene) {
    return [scene.city, scene.country].filter(Boolean).join(" / ");
  }

  function formatHomeAway(value) {
    if (value === "home") {
      return "ホーム";
    }

    if (value === "away") {
      return "アウェイ";
    }

    return "";
  }

  function formatDisplayDate(dateText) {
    if (!dateText) {
      return "";
    }

    return dateText.replace(/-/g, ".");
  }

  function getSceneTypeLabel(scene) {
    const labels = {
      opening: "OPENING",
      history: "HISTORY",
      worldcup: "WORLD CUP",
      overview: "OVERVIEW",
      match: "MATCH",
      special: "SPECIAL",
      climax: "CLIMAX",
      summary: "SUMMARY",
      ending: "ENDING",
    };

    return labels[scene.type] || "SCENE";
  }

  function getSceneBadgeText(scene) {
    if (scene.specialStyle === "qualification") {
      return "8大会連続W杯出場決定";
    }

    if (scene.type === "opening") {
      return "ROAD TO 2026";
    }

    if (scene.specialStyle === "forfeit") {
      return "試合不開催";
    }

    if (scene.type === "worldcup") {
      return "WORLD CUP HISTORY";
    }

    if (scene.type === "summary") {
      return "QUALIFIERS SUMMARY";
    }

    if (scene.type === "ending") {
      return "ROAD TO 2026";
    }

    if (scene.highlight) {
      return "KEY SCENE";
    }

    return "";
  }

  function shouldShowPopup(scene) {
    return (
      scene.popup &&
      ["match", "climax", "special", "worldcup"].includes(scene.type)
    );
  }

  function getPopupLines(scene) {
    if (scene.specialStyle === "qualification") {
      return [
        "8大会連続W杯出場決定",
        scene.score,
        formatPopupScorers(scene.scorers),
      ].filter(Boolean);
    }

    if (scene.specialStyle === "forfeit") {
      return ["試合不開催", scene.score, "不戦勝扱い"].filter(Boolean);
    }

    if (scene.type === "worldcup") {
      return [
        scene.title,
        scene.host ? `開催国: ${scene.host}` : "",
        scene.resultText ? `成績: ${scene.resultText}` : "",
      ].filter(Boolean);
    }

    return [
      scene.score || scene.title,
      scene.date,
      scene.venue,
      formatPlace(scene),
    ].filter(Boolean);
  }

  function getPopupClassName(scene) {
    return scene.specialStyle === "qualification" ? "popup--qualification" : "";
  }

  function formatPopupScorers(scorers) {
    if (!Array.isArray(scorers) || !scorers.length) {
      return "";
    }

    return scorers
      .map((scorer) => {
        const parsed = parseScorer(scorer);
        return [parsed.time, parsed.name].filter(Boolean).join(" ");
      })
      .join(" / ");
  }

  function closePopup() {
    if (!currentPopup) {
      return;
    }

    currentPopup.remove();
    currentPopup = null;
  }

  function stopOrbit() {
    if (orbitTimerId !== null) {
      window.clearTimeout(orbitTimerId);
      orbitTimerId = null;
    }

    clearCameraWaitTimers();

    if (map) {
      map.stop();
    }
  }

  function clearAutoplayTimer() {
    if (autoplayTimerId !== null) {
      window.clearTimeout(autoplayTimerId);
      autoplayTimerId = null;
    }
  }

  function normalizeSceneIndex(index) {
    const count = storyScenes.length;
    return ((index % count) + count) % count;
  }

  function isCameraAlreadyAtScene(camera) {
    const center = map.getCenter();
    const targetCenter = maplibregl.LngLat.convert(camera.center);
    const bearingDifference = Math.abs(normalizeBearing(map.getBearing() - camera.bearing));

    return (
      Math.abs(center.lng - targetCenter.lng) < 0.000001 &&
      Math.abs(center.lat - targetCenter.lat) < 0.000001 &&
      Math.abs(map.getZoom() - camera.zoom) < 0.001 &&
      Math.abs(map.getPitch() - camera.pitch) < 0.001 &&
      bearingDifference < 0.001
    );
  }

  function normalizeBearing(value) {
    return ((((value + 180) % 360) + 360) % 360) - 180;
  }

  function degreesToRadians(value) {
    return (value * Math.PI) / 180;
  }

  function clearCameraWaitTimers() {
    cameraWaitTimerIds.forEach((timerId) => {
      window.clearTimeout(timerId);
    });
    cameraWaitTimerIds.clear();
  }

  function padSceneNumber(value) {
    return String(value).padStart(2, "0");
  }

  function easeInOutCubic(value) {
    return value < 0.5
      ? 4 * value * value * value
      : 1 - Math.pow(-2 * value + 2, 3) / 2;
  }

  function easeInOutSine(value) {
    return -(Math.cos(Math.PI * value) - 1) / 2;
  }

  function easeOutQuart(value) {
    return 1 - Math.pow(1 - value, 4);
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }
})();
