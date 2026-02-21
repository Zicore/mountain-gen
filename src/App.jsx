import React, { useState, useEffect, useRef } from 'react';
import { Download, Mountain, Layers, Maximize, Sliders, Hexagon, Image as ImageIcon, Droplets, Hash, Sun, Eye, Map, X, Globe } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// --- STABLE SEEDED PERLIN NOISE IMPLEMENTATION ---
function mulberry32(a) {
    return function () {
        var t = a += 0x6D2B79F5;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }
}

const createNoise2D = (seed) => {
    const random = mulberry32(seed);
    const p = new Uint8Array(512);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
        const n = Math.floor(random() * (i + 1));
        const temp = p[i];
        p[i] = p[n];
        p[n] = temp;
    }
    for (let i = 0; i < 256; i++) p[256 + i] = p[i];

    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (t, a, b) => a + t * (b - a);
    const grad = (hash, x, y) => {
        const h = hash & 15;
        const u = h < 8 ? x : y;
        const v = h < 4 ? y : h === 12 || h === 14 ? x : 0;
        return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
    };

    return (x, y) => {
        const X = Math.floor(x) & 255;
        const Y = Math.floor(y) & 255;
        x -= Math.floor(x);
        y -= Math.floor(y);
        const u = fade(x);
        const v = fade(y);
        const A = p[X] + Y, B = p[X + 1] + Y;
        const res = lerp(v,
            lerp(u, grad(p[A], x, y), grad(p[B], x - 1, y)),
            lerp(u, grad(p[A + 1], x, y - 1), grad(p[B + 1], x - 1, y - 1))
        );
        return (res + 1) / 2;
    };
};

export default function App() {
    // --- STATE ---
    const [sceneReady, setSceneReady] = useState(false);
    const [activePreset, setActivePreset] = useState('Alpine');
    const [isExporting, setIsExporting] = useState(false);

    // States for the heightmap
    const [showHeightmap, setShowHeightmap] = useState(false);
    const [heightmapUrl, setHeightmapUrl] = useState('');

    // Preset configurations (now memorized per tab)
    const [configs, setConfigs] = useState({
        'Alpine': { 
            baseSize: 100,
            maxHeight: 24, 
            valleySpread: 1.3, 
            layer1Strength: 1.0, 
            layer1Scale: 0.03, 
            layer1Octaves: 5, 
            layer2Strength: 0.6,
             layer2Scale: 0.034,
              layer2Octaves: 6,
               erosion: true, 
               snowLine: 18, style: 'pbr', canyons: true, canyonDepth: 0.35, canyonWidth: 2.5, canyonFreq: 0.02, canyonCount: 1 },
        'Rolling Hills': { baseSize: 120, maxHeight: 18, valleySpread: 1.6, layer1Strength: 1.0, layer1Scale: 0.008, layer1Octaves: 4, layer2Strength: 0.35, layer2Scale: 0.02, layer2Octaves: 3, erosion: false, snowLine: 50, style: 'pbr', canyons: true, canyonDepth: 0.15, canyonWidth: 6.0, canyonFreq: 0.01, canyonCount: 1 },
        'Mesa': { baseSize: 100, maxHeight: 25, valleySpread: 1.0, layer1Strength: 1.0, layer1Scale: 0.02, layer1Octaves: 2, layer2Strength: 0.4, layer2Scale: 0.05, layer2Octaves: 4, erosion: true, snowLine: 20, style: 'pbr', canyons: true, canyonDepth: 0.7, canyonWidth: 3.0, canyonFreq: 0.03, canyonCount: 2 }
    });

    const [globalParams, setGlobalParams] = useState({
        seed: 1337,
        skybox: true,
        resolution: 150,
        textureResolution: 512,
        islandMode: true,
        waterLevel: 7,
        islandRadius: 0.85,
        islandFalloff: 0.5,
        oceanDepth: 10,
        centralPeak: 0.2
    });

    const activeConfig = configs[activePreset];

    // --- REFS ---
    const mountRef = useRef(null);
    const sceneRef = useRef(null);
    const cameraRef = useRef(null);
    const rendererRef = useRef(null);
    const meshRef = useRef(null); // References the TerrainGroup

    // --- INITIALIZE THREE.JS SCENE ---
    useEffect(() => {
        if (!mountRef.current) return;

        const scene = new THREE.Scene();
        sceneRef.current = scene;

        const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
        camera.position.set(0, 30, 60);
        cameraRef.current = camera;

        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        mountRef.current.appendChild(renderer.domElement);
        rendererRef.current = renderer;
        setSceneReady(true);

        const controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.05;
        controls.maxPolarAngle = Math.PI / 2 + 0.1;

        const ambientLight = new THREE.AmbientLight(0xffecd2, 0.5);
        scene.add(ambientLight);

        const dirLight = new THREE.DirectionalLight(0xfff0c8, 1.1);
        dirLight.position.set(80, 100, -80);
        scene.add(dirLight);

        const fillLight = new THREE.DirectionalLight(0xb4d7ff, 0.3);
        fillLight.position.set(-40, 20, 60);
        scene.add(fillLight);

        let animationId;
        const animate = () => {
            animationId = requestAnimationFrame(animate);
            controls.update();
            renderer.render(scene, camera);
        };
        animate();

        const handleResize = () => {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
        };
        window.addEventListener('resize', handleResize);

        return () => {
            setSceneReady(false);
            window.removeEventListener('resize', handleResize);
            cancelAnimationFrame(animationId);
            if (mountRef.current && renderer.domElement) {
                mountRef.current.removeChild(renderer.domElement);
            }
            renderer.dispose();
        };
    }, []);

    // --- SKYBOX & SUN UPDATE ---
    useEffect(() => {
        if (!sceneRef.current) return;

        const scene = sceneRef.current;
        if (globalParams.skybox) {
            scene.background = new THREE.Color(0x9ad8f5);
            scene.fog = new THREE.Fog(0x9ad8f5, 120, 400);

            if (!scene.getObjectByName('SunMesh')) {
                const sunGeom = new THREE.SphereGeometry(6, 32, 32);
                const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
                const sun = new THREE.Mesh(sunGeom, sunMat);
                sun.name = 'SunMesh';
                sun.position.set(80, 100, -80);
                scene.add(sun);

                // Sun glow
                const glowGeom = new THREE.SphereGeometry(12, 32, 32);
                const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6, transparent: true, opacity: 0.15 });
                const glow = new THREE.Mesh(glowGeom, glowMat);
                glow.name = 'SunGlow';
                glow.position.set(80, 100, -80);
                scene.add(glow);
            }
        } else {
            scene.background = new THREE.Color(0x0f172a);
            scene.fog = null;
            ['SunMesh', 'SunGlow'].forEach(name => {
                const obj = scene.getObjectByName(name);
                if (obj) {
                    obj.geometry.dispose();
                    obj.material.dispose();
                    scene.remove(obj);
                }
            });
        }
    }, [globalParams.skybox]);

    // Helper function to calculate height at coordinate (x, z)
    const calculateHeightAt = (x, z, config, noise2D, presetName, currentGlobalParams) => {
        // --- LAYER 1: Base Shape (Standard fBm) ---
        let h1 = 0;
        let amp1 = 1;
        let freq1 = config.layer1Scale;
        let maxAmp1 = 0;

        for (let o = 0; o < config.layer1Octaves; o++) {
            h1 += noise2D(x * freq1 + o * 100, z * freq1 + o * 100) * amp1;
            maxAmp1 += amp1;
            amp1 *= 0.5;
            freq1 *= 2.0;
        }
        h1 = h1 / maxAmp1;

        // --- LAYER 2: Details & Fake Erosion ---
        let h2 = 0;
        let amp2 = 1;
        let freq2 = config.layer2Scale;
        let maxAmp2 = 0;
        let erosionWeight = 1.0;

        for (let o = 0; o < config.layer2Octaves; o++) {
            let n = noise2D(x * freq2 + 500 + o * 100, z * freq2 + 500 + o * 100);

            if (config.erosion) {
                n = n * 2.0 - 1.0;
                n = 1.0 - Math.abs(n);
                n *= n;
                n *= erosionWeight;
                erosionWeight = Math.min(1.0, Math.max(0.0, n * 2.0));
            }

            h2 += n * amp2;
            maxAmp2 += amp2;
            amp2 *= 0.5;
            freq2 *= 2.0;
        }
        h2 = h2 / maxAmp2;

        // Combine layers (Normalized to 0-1)
        const totalStrength = config.layer1Strength + config.layer2Strength || 0.001;
        let combinedNormalized = (h1 * config.layer1Strength + h2 * config.layer2Strength) / totalStrength;

        // --- CENTRAL PEAK BIAS (Radial height boost) ---
        if (currentGlobalParams.islandMode && currentGlobalParams.centralPeak > 0) {
            const nx = x / (config.baseSize / 2);
            const nz = z / (config.baseSize / 2);
            const dist = Math.sqrt(nx * nx + nz * nz);

            // Dome shape: 1 at center, 0 at radius edge
            const peakT = Math.min(1, dist / currentGlobalParams.islandRadius);
            const dome = 1 - peakT * peakT; // Quadratic falloff for natural peak shape

            // Boost terrain height toward center
            combinedNormalized += dome * currentGlobalParams.centralPeak;
        }

        // --- CANYONS (Noise-driven carved paths) ---
        if (config.canyons && config.canyonCount > 0) {
            const cw = config.canyonWidth;
            const cd = config.canyonDepth;
            const cf = config.canyonFreq;
            const count = config.canyonCount;

            for (let c = 0; c < count; c++) {
                const seedOffset = c * 1000 + 7777;
                // Canyon path: winding line along one axis, offset by noise on the other
                // Alternate direction per canyon (x-aligned vs z-aligned)
                const along = c % 2 === 0 ? x : z;
                const across = c % 2 === 0 ? z : x;

                // Path center: use noise to make it wander
                const pathCenter = noise2D(along * cf + seedOffset, seedOffset) * (config.baseSize * 0.4)
                    + noise2D(along * cf * 2.5 + seedOffset + 300, seedOffset + 300) * (config.baseSize * 0.12);

                // Distance from canyon center line
                const distToPath = Math.abs(across - pathCenter);

                // Canyon profile: smoothstep carve
                const t = Math.min(1, Math.max(0, distToPath / cw));
                const carveProfile = 1 - t * t * (3 - 2 * t);

                // Only carve downward, scale by depth
                combinedNormalized -= carveProfile * cd;
            }
        }

        // --- ISLAND MASK (Smoothstep Falloff with Ocean Floor) ---
        if (currentGlobalParams.islandMode) {
            const nx = x / (config.baseSize / 2);
            const nz = z / (config.baseSize / 2);
            const dist = Math.sqrt(nx * nx + nz * nz);

            const radius = currentGlobalParams.islandRadius;
            const falloffWidth = currentGlobalParams.islandFalloff;

            // t: 0 at coast edge, 1 at full ocean depth
            const t = Math.min(1, Math.max(0, (dist - radius) / falloffWidth));
            // Smoothstep for natural transition
            const smooth = t * t * (3 - 2 * t);

            // Blend terrain into ocean floor
            const oceanFloor = -currentGlobalParams.oceanDepth / config.maxHeight;
            combinedNormalized = combinedNormalized * (1 - smooth) + oceanFloor * smooth;
        }

        // Valleys / Flat plains (Power Curve) with height compensation
        if (config.valleySpread !== undefined) {
            const compensation = Math.pow(1.35, config.valleySpread - 1.0);
            const sign = Math.sign(combinedNormalized);
            // Math.abs prevents NaN errors if values drop below 0 due to island mask
            combinedNormalized = sign * Math.pow(Math.abs(combinedNormalized), config.valleySpread) * compensation;
        }

        let finalHeight = combinedNormalized * config.maxHeight;

        // Apply preset modifiers
        if (presetName === 'Mesa') {
            finalHeight = Math.min(finalHeight, config.maxHeight * 0.6) * 1.3;
        } else if (presetName === 'Alpine') {
            finalHeight = Math.sign(finalHeight) * Math.pow(Math.abs(finalHeight) / config.maxHeight, 1.2) * config.maxHeight;
        }
        return finalHeight;
    };

    // --- GENERATE / UPDATE MESH ---
    useEffect(() => {
        if (!sceneRef.current) return;

        // Cleanup: Delete entire TerrainGroup (Mountain + Water)
        if (meshRef.current) {
            meshRef.current.children.forEach(child => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) {
                    if (child.material.map) child.material.map.dispose();
                    if (Array.isArray(child.material)) child.material.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
                    else child.material.dispose();
                }
            });
            sceneRef.current.remove(meshRef.current);
        }

        const terrainGroup = new THREE.Group();
        terrainGroup.name = 'TerrainGroup';

        const noise2D = createNoise2D(globalParams.seed);
        const segments = globalParams.resolution;
        const geometry = new THREE.PlaneGeometry(activeConfig.baseSize, activeConfig.baseSize, segments, segments);
        geometry.rotateX(-Math.PI / 2);

        const positions = geometry.attributes.position;

        // Set vertex heights
        for (let i = 0; i < positions.count; i++) {
            const x = positions.getX(i);
            const z = positions.getZ(i);
            const finalHeight = calculateHeightAt(x, z, activeConfig, noise2D, activePreset, globalParams);
            positions.setY(i, finalHeight);
        }

        geometry.computeVertexNormals();

        // --- Generate biome texture at independent resolution ---
        const texSize = globalParams.textureResolution;
        const texData = new Uint8Array(texSize * texSize * 4);
        const colorObj = new THREE.Color();

        const colorSnow = new THREE.Color(0xe2e8f0);
        const colorRock = new THREE.Color(0x64748b);
        const colorGrass = new THREE.Color(0x3f6212);
        const colorSand = new THREE.Color(0xd4b483);
        const colorWaterBottom = new THREE.Color(0x1e3a8a);

        for (let ty = 0; ty < texSize; ty++) {
            for (let tx = 0; tx < texSize; tx++) {
                // Map texture pixel to world position (matching PlaneGeometry UV layout)
                const px = (tx / (texSize - 1)) * activeConfig.baseSize - (activeConfig.baseSize / 2);
                const pz = (ty / (texSize - 1)) * activeConfig.baseSize - (activeConfig.baseSize / 2);

                const h = calculateHeightAt(px, pz, activeConfig, noise2D, activePreset, globalParams);

                if (h > activeConfig.snowLine) {
                    colorObj.copy(colorSnow);
                } else if (h > activeConfig.snowLine - 4) {
                    const blend = (h - (activeConfig.snowLine - 4)) / 4;
                    colorObj.copy(colorRock).lerp(colorSnow, blend);
                } else if (h > activeConfig.snowLine - 10) {
                    const blend = (h - (activeConfig.snowLine - 10)) / 6;
                    colorObj.copy(colorGrass).lerp(colorRock, blend);
                } else if (globalParams.islandMode) {
                    if (h > globalParams.waterLevel + 1.5) {
                        colorObj.copy(colorGrass);
                    } else if (h > globalParams.waterLevel) {
                        const blend = (h - globalParams.waterLevel) / 1.5;
                        colorObj.copy(colorSand).lerp(colorGrass, blend);
                    } else {
                        const blend = Math.max(0, (h - (globalParams.waterLevel - 6)) / 6);
                        colorObj.copy(colorWaterBottom).lerp(colorSand, blend);
                    }
                } else {
                    colorObj.copy(colorGrass);
                }

                // UV origin is bottom-left, so flip Y
                const idx = ((texSize - 1 - ty) * texSize + tx) * 4;
                texData[idx] = Math.floor(colorObj.r * 255);
                texData[idx + 1] = Math.floor(colorObj.g * 255);
                texData[idx + 2] = Math.floor(colorObj.b * 255);
                texData[idx + 3] = 255;
            }
        }

        const biomeTexture = new THREE.DataTexture(texData, texSize, texSize, THREE.RGBAFormat);
        biomeTexture.name = 'TerrainColor';
        biomeTexture.image.name = 'TerrainColor';
        biomeTexture.needsUpdate = true;
        biomeTexture.minFilter = THREE.LinearFilter;
        biomeTexture.magFilter = THREE.LinearFilter;

        let material;
        if (activeConfig.style === 'stylized') {
            material = new THREE.MeshStandardMaterial({
                name: 'Terrain',
                map: biomeTexture,
                flatShading: true,
                roughness: 0.9,
                metalness: 0.0
            });
        } else {
            material = new THREE.MeshStandardMaterial({
                name: 'Terrain',
                map: biomeTexture,
                flatShading: false,
                roughness: 0.6,
                metalness: 0.1
            });
        }

        const mountainMesh = new THREE.Mesh(geometry, material);
        mountainMesh.name = 'MountainMesh';
        terrainGroup.add(mountainMesh);

        // Generate water plane if island mode is active
        if (globalParams.islandMode) {
            const waterSize = activeConfig.baseSize * 1.5; // Slightly larger than the terrain
            const waterGeo = new THREE.PlaneGeometry(waterSize, waterSize);
            waterGeo.rotateX(-Math.PI / 2);

            const waterMat = new THREE.MeshStandardMaterial({
                name: 'Water',
                color: 0x0ea5e9, // Tailwind sky-500
                transparent: true,
                opacity: 0.65,
                roughness: 0.1,
                metalness: 0.6
            });

            const waterMesh = new THREE.Mesh(waterGeo, waterMat);
            waterMesh.name = 'WaterMesh';
            waterMesh.position.y = globalParams.waterLevel;
            terrainGroup.add(waterMesh);
        }

        sceneRef.current.add(terrainGroup);
        meshRef.current = terrainGroup;

    }, [configs, activePreset, globalParams]);

    // --- HEIGHTMAP GENERATOR ---
    const generateHeightmapCanvas = () => {
        const size = globalParams.textureResolution;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const imgData = ctx.createImageData(size, size);

        const noise2D = createNoise2D(globalParams.seed);

        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const px = (x / (size - 1)) * activeConfig.baseSize - (activeConfig.baseSize / 2);
                const pz = (y / (size - 1)) * activeConfig.baseSize - (activeConfig.baseSize / 2);

                const finalHeight = calculateHeightAt(px, pz, activeConfig, noise2D, activePreset, globalParams);

                // Grayscale mapping: Underwater/0 becomes black (0)
                let gray = Math.floor((finalHeight / activeConfig.maxHeight) * 255);
                gray = Math.max(0, Math.min(255, gray));

                const idx = (y * size + x) * 4;
                imgData.data[idx] = gray;     // R
                imgData.data[idx + 1] = gray;   // G
                imgData.data[idx + 2] = gray;   // B
                imgData.data[idx + 3] = 255;    // A
            }
        }
        ctx.putImageData(imgData, 0, 0);
        return canvas;
    };

    const handlePreviewHeightmap = () => {
        const canvas = generateHeightmapCanvas();
        setHeightmapUrl(canvas.toDataURL('image/png'));
        setShowHeightmap(true);
    };

    const handleExportHeightmap = () => {
        const canvas = generateHeightmapCanvas();
        const link = document.createElement('a');
        link.download = `Heightmap_${activePreset}_${globalParams.seed}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    };

    // --- EVENT HANDLERS ---
    const handleParamChange = (key, value) => {
        setConfigs(prev => ({
            ...prev,
            [activePreset]: { ...prev[activePreset], [key]: value }
        }));
    };

    const handleGlobalChange = (key, value) => {
        setGlobalParams(prev => ({ ...prev, [key]: value }));
    };

    const handlePresetChange = (presetName) => {
        setActivePreset(presetName);
    };

    const handleExport = () => {
        if (!sceneRef.current) return;
        setIsExporting(true);

        const exporter = new GLTFExporter();

        // Plugin to inject image names into glTF output
        exporter.register(function (writer) {
            const origProcessImage = writer.processImage.bind(writer);
            writer.processImage = function (image, format, flipY, mimeType) {
                const index = origProcessImage(image, format, flipY, mimeType);
                if (image && image.name && this.json.images && this.json.images[index]) {
                    this.json.images[index].name = image.name;
                }
                return index;
            };
            return {};
        });

        const group = sceneRef.current.getObjectByName('TerrainGroup');

        if (!group) {
            setIsExporting(false);
            return;
        }

        // Generate heightmap texture and attach as emissiveMap on terrain material
        const mountainMesh = group.getObjectByName('MountainMesh');
        let heightmapTex = null;
        let originalEmissive = null;
        let originalEmissiveMap = null;
        let originalEmissiveIntensity = null;

        if (mountainMesh && mountainMesh.material) {
            const texSize = globalParams.textureResolution;
            const hmData = new Uint8Array(texSize * texSize * 4);
            const noise2D = createNoise2D(globalParams.seed);

            for (let ty = 0; ty < texSize; ty++) {
                for (let tx = 0; tx < texSize; tx++) {
                    const px = (tx / (texSize - 1)) * activeConfig.baseSize - (activeConfig.baseSize / 2);
                    const pz = (ty / (texSize - 1)) * activeConfig.baseSize - (activeConfig.baseSize / 2);
                    const h = calculateHeightAt(px, pz, activeConfig, noise2D, activePreset, globalParams);

                    let gray = Math.floor((h / activeConfig.maxHeight) * 255);
                    gray = Math.max(0, Math.min(255, gray));

                    const idx = ((texSize - 1 - ty) * texSize + tx) * 4;
                    hmData[idx] = gray;
                    hmData[idx + 1] = gray;
                    hmData[idx + 2] = gray;
                    hmData[idx + 3] = 255;
                }
            }

            heightmapTex = new THREE.DataTexture(hmData, texSize, texSize, THREE.RGBAFormat);
            heightmapTex.name = 'Heightmap';
            heightmapTex.image.name = 'Heightmap';
            heightmapTex.needsUpdate = true;
            heightmapTex.minFilter = THREE.LinearFilter;
            heightmapTex.magFilter = THREE.LinearFilter;

            // Store originals and attach heightmap as emissive map (glTF supported)
            originalEmissive = mountainMesh.material.emissive.clone();
            originalEmissiveMap = mountainMesh.material.emissiveMap;
            originalEmissiveIntensity = mountainMesh.material.emissiveIntensity;

            mountainMesh.material.emissive.set(0xffffff);
            mountainMesh.material.emissiveMap = heightmapTex;
            mountainMesh.material.emissiveIntensity = 0.001; // Near-zero so it exports but doesn't affect visuals
            mountainMesh.material.needsUpdate = true;
        }

        exporter.parse(group, (gltf) => {
            // Restore original material state
            if (mountainMesh && mountainMesh.material && heightmapTex) {
                mountainMesh.material.emissive.copy(originalEmissive);
                mountainMesh.material.emissiveMap = originalEmissiveMap;
                mountainMesh.material.emissiveIntensity = originalEmissiveIntensity;
                mountainMesh.material.needsUpdate = true;
                heightmapTex.dispose();
            }
            const blob = new Blob([gltf], { type: 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `Island_${activePreset}_${Math.floor(Date.now() / 1000)}.glb`;
            link.click();
            URL.revokeObjectURL(url);
            setIsExporting(false);
        }, (error) => {
            // Restore original material state on error too
            if (mountainMesh && mountainMesh.material && heightmapTex) {
                mountainMesh.material.emissive.copy(originalEmissive);
                mountainMesh.material.emissiveMap = originalEmissiveMap;
                mountainMesh.material.emissiveIntensity = originalEmissiveIntensity;
                mountainMesh.material.needsUpdate = true;
                heightmapTex.dispose();
            }
            console.error('GLB export failed:', error);
            setIsExporting(false);
        }, { binary: true });
    };

    // --- UI COMPONENTS ---
    const Slider = ({ label, paramKey, min, max, step, isGlobal = false, logarithmic = false }) => {
        const value = isGlobal ? globalParams[paramKey] : activeConfig[paramKey];
        const setValue = isGlobal
            ? (v) => handleGlobalChange(paramKey, v)
            : (v) => handleParamChange(paramKey, v);

        // Logarithmic mapping: slider position (0-1) <-> actual value
        const toSlider = (val) => {
            if (!logarithmic) return val;
            const logMin = Math.log(min);
            const logMax = Math.log(max);
            return (Math.log(val) - logMin) / (logMax - logMin) * 1000;
        };
        const fromSlider = (pos) => {
            if (!logarithmic) return parseFloat(pos);
            const logMin = Math.log(min);
            const logMax = Math.log(max);
            return Math.exp(logMin + (pos / 1000) * (logMax - logMin));
        };

        const onChange = (e) => {
            let v = fromSlider(parseFloat(e.target.value));
            if (logarithmic) {
                // Round to reasonable precision
                const decimals = v < 0.1 ? 4 : v < 1 ? 3 : 2;
                v = parseFloat(v.toFixed(decimals));
            }
            setValue(v);
        };

        const sliderMin = logarithmic ? 0 : min;
        const sliderMax = logarithmic ? 1000 : max;
        const sliderStep = logarithmic ? 1 : step;

        return (
            <div className="mb-3">
                <div className="flex justify-between items-center mb-1">
                    <span className="text-gray-400 text-xs">{label}</span>
                    <span className="text-emerald-400 text-xs font-mono bg-emerald-400/10 px-1.5 py-0.5 rounded">
                        {logarithmic ? Number(value).toPrecision(3) : Number(value).toFixed(step < 1 ? 2 : 0)}
                    </span>
                </div>
                <input
                    type="range"
                    min={sliderMin} max={sliderMax} step={sliderStep}
                    value={toSlider(value)}
                    onChange={onChange}
                    className="w-full custom-slider"
                />
            </div>
        );
    };

    const Toggle = ({ label, paramKey, icon: Icon, isGlobal = false }) => {
        const value = isGlobal ? globalParams[paramKey] : activeConfig[paramKey];
        const toggleFn = isGlobal ? () => handleGlobalChange(paramKey, !value) : () => handleParamChange(paramKey, !value);

        return (
            <div className="flex justify-between items-center mb-3 bg-slate-800/50 p-2.5 rounded-lg border border-slate-700/50">
                <span className="text-emerald-300 text-xs font-semibold flex items-center gap-2">
                    <Icon size={14} /> {label}
                </span>
                <button
                    onClick={toggleFn}
                    className={`w-10 h-5 rounded-full relative transition-colors duration-200 ${value ? 'bg-emerald-500' : 'bg-slate-600'}`}
                >
                    <div className={`w-3.5 h-3.5 bg-white rounded-full absolute top-0.5 transition-transform duration-200 ${value ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
            </div>
        );
    };

    return (
        <div className="w-full h-screen overflow-hidden bg-slate-900 relative font-sans text-gray-100">
            <style dangerouslySetInnerHTML={{
                __html: `
                .custom-slider {
                    -webkit-appearance: none;
                    background: transparent;
                }
                .custom-slider::-webkit-slider-thumb {
                    -webkit-appearance: none;
                    height: 14px;
                    width: 14px;
                    border-radius: 50%;
                    background: #34d399; 
                    cursor: pointer;
                    margin-top: -4px;
                    box-shadow: 0 0 10px rgba(52, 211, 153, 0.4);
                    transition: transform 0.1s;
                }
                .custom-slider::-webkit-slider-thumb:hover {
                    transform: scale(1.2);
                }
                .custom-slider::-webkit-slider-runnable-track {
                    width: 100%;
                    height: 6px;
                    cursor: pointer;
                    background: #475569; 
                    border-radius: 3px;
                }
                .custom-slider::-moz-range-track {
                    width: 100%;
                    height: 6px;
                    cursor: pointer;
                    background: #475569; 
                    border-radius: 3px;
                }
                .custom-slider:focus { outline: none; }
                
                /* Custom Scrollbar for Sidebar */
                .custom-scrollbar::-webkit-scrollbar { width: 6px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #475569; }
            `}} />

            <div ref={mountRef} className="absolute inset-0" />

            {!sceneReady && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-900 text-emerald-400 flex-col gap-4">
                    <Mountain size={48} className="animate-pulse" />
                    <p className="font-mono text-sm tracking-widest uppercase">Initializing Engine...</p>
                </div>
            )}

            <div className="absolute right-4 top-4 bottom-12 w-80 bg-slate-900/80 backdrop-blur-xl border border-slate-700/50 rounded-2xl p-5 shadow-2xl flex flex-col overflow-y-auto custom-scrollbar">

                {/* HEADER */}
                <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-700/50">
                    <div className="bg-emerald-500/20 p-2 rounded-lg">
                        <Mountain className="text-emerald-400" size={24} />
                    </div>
                    <div>
                        <h1 className="text-lg font-bold tracking-wide">Mountain Gen</h1>
                        <p className="text-xs text-slate-400">Pro Asset Generator</p>
                    </div>
                </div>

                {/* PRESETS */}
                <div className="mb-5">
                    <div className="grid grid-cols-3 gap-2">
                        {Object.keys(configs).map(preset => (
                            <button
                                key={preset}
                                onClick={() => handlePresetChange(preset)}
                                className={`py-1.5 px-1 text-xs rounded-lg transition-all border ${activePreset === preset
                                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                                        : 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                                    }`}
                            >
                                {preset}
                            </button>
                        ))}
                    </div>
                </div>

                {/* MATERIAL TOGGLE */}
                <div className="mb-6">
                    <div className="flex bg-slate-800 p-1 rounded-lg border border-slate-700">
                        <button
                            onClick={() => handleParamChange('style', 'stylized')}
                            className={`flex-1 py-1 text-xs rounded-md flex items-center justify-center gap-2 transition-all ${activeConfig.style === 'stylized' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                                }`}
                        >
                            <Hexagon size={12} /> Stylized
                        </button>
                        <button
                            onClick={() => handleParamChange('style', 'pbr')}
                            className={`flex-1 py-1 text-xs rounded-md flex items-center justify-center gap-2 transition-all ${activeConfig.style === 'pbr' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                                }`}
                        >
                            <ImageIcon size={12} /> PBR
                        </button>
                    </div>
                </div>

                {/* PARAMETERS */}
                <div className="flex-1">

                    {/* GLOBAL */}
                    <div className="mb-4 bg-slate-800/30 p-3 rounded-xl border border-slate-700/30">
                        <h2 className="text-[10px] uppercase tracking-wider text-slate-400 mb-3 font-bold flex items-center gap-2">
                            <Maximize size={12} /> Global & Environment
                        </h2>

                        <div className="flex justify-between items-center mb-3 bg-slate-800/50 p-2.5 rounded-lg border border-slate-700/50">
                            <span className="text-emerald-300 text-xs font-semibold flex items-center gap-2">
                                <Hash size={14} /> Seed
                            </span>
                            <div className="flex gap-2">
                                <input
                                    type="number"
                                    value={globalParams.seed}
                                    onChange={(e) => handleGlobalChange('seed', parseInt(e.target.value) || 0)}
                                    className="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-xs text-emerald-400 font-mono outline-none focus:border-emerald-500"
                                />
                                <button
                                    onClick={() => handleGlobalChange('seed', Math.floor(Math.random() * 999999))}
                                    className="bg-slate-700 hover:bg-emerald-600 text-white rounded px-2 py-1 text-[10px] font-bold transition-colors"
                                >
                                    RND
                                </button>
                            </div>
                        </div>

                        <Toggle label="Skybox & Sun" paramKey="skybox" icon={Sun} isGlobal={true} />
                        <Toggle label="Island Mode" paramKey="islandMode" icon={Globe} isGlobal={true} />
                        {globalParams.islandMode && (
                            <div className="bg-slate-900/50 p-2 rounded-lg mb-3 border border-slate-700/50">
                                <Slider label="Water Level" paramKey="waterLevel" min={0} max={20} step={0.5} isGlobal={true} />
                                <Slider label="Island Radius" paramKey="islandRadius" min={0.3} max={2.0} step={0.05} isGlobal={true} />
                                <Slider label="Coast Width" paramKey="islandFalloff" min={0.1} max={1.5} step={0.05} isGlobal={true} />
                                <Slider label="Ocean Depth" paramKey="oceanDepth" min={1} max={30} step={1} isGlobal={true} />
                                <Slider label="Central Peak" paramKey="centralPeak" min={0} max={1.5} step={0.05} isGlobal={true} />
                            </div>
                        )}
                        <Slider label="Mesh Resolution" paramKey="resolution" min={50} max={350} step={10} isGlobal={true} />
                        <Slider label="Texture Resolution" paramKey="textureResolution" min={256} max={2048} step={256} isGlobal={true} />
                        <Slider label="Terrain Size" paramKey="baseSize" min={30} max={150} step={1} />
                        <Slider label="Max Height" paramKey="maxHeight" min={5} max={60} step={1} />
                        <Slider label="Valley Spread" paramKey="valleySpread" min={0.5} max={4.0} step={0.1} />
                        <Slider label="Snow Line" paramKey="snowLine" min={0} max={60} step={1} />
                    </div>

                    {/* LAYER 1 */}
                    <div className="mb-4 bg-slate-800/30 p-3 rounded-xl border border-slate-700/30">
                        <h2 className="text-[10px] uppercase tracking-wider text-emerald-500 mb-3 font-bold flex items-center gap-2">
                            <Layers size={12} /> Layer 1: Base Shape
                        </h2>
                        <Slider label="Strength" paramKey="layer1Strength" min={0} max={1} step={0.05} />
                        <Slider label="Frequency" paramKey="layer1Scale" min={0.005} max={0.15} step={0.001} logarithmic={true} />
                        <Slider label="Octaves" paramKey="layer1Octaves" min={1} max={6} step={1} />
                    </div>

                    {/* LAYER 2 */}
                    <div className="mb-2 bg-slate-800/30 p-3 rounded-xl border border-slate-700/30">
                        <h2 className="text-[10px] uppercase tracking-wider text-emerald-500 mb-3 font-bold flex items-center gap-2">
                            <Layers size={12} /> Layer 2: Details
                        </h2>
                        <Slider label="Strength" paramKey="layer2Strength" min={0} max={1} step={0.05} />
                        <Slider label="Frequency" paramKey="layer2Scale" min={0.005} max={0.25} step={0.001} logarithmic={true} />
                        <Slider label="Octaves" paramKey="layer2Octaves" min={1} max={8} step={1} />
                        <Toggle label="Fake Erosion" paramKey="erosion" icon={Droplets} />
                    </div>

                    {/* CANYONS */}
                    <div className="mb-2 bg-slate-800/30 p-3 rounded-xl border border-slate-700/30">
                        <h2 className="text-[10px] uppercase tracking-wider text-emerald-500 mb-3 font-bold flex items-center gap-2">
                            <Sliders size={12} /> Canyons
                        </h2>
                        <Toggle label="Enable Canyons" paramKey="canyons" icon={Mountain} />
                        {activeConfig.canyons && (
                            <>
                                <Slider label="Canyon Count" paramKey="canyonCount" min={1} max={4} step={1} />
                                <Slider label="Depth" paramKey="canyonDepth" min={0.1} max={1.5} step={0.05} />
                                <Slider label="Width" paramKey="canyonWidth" min={1} max={10} step={0.5} />
                                <Slider label="Waviness" paramKey="canyonFreq" min={0.005} max={0.1} step={0.001} logarithmic={true} />
                            </>
                        )}
                    </div>

                </div>

                {/* EXPORT BUTTON */}
                <div className="pt-3 mt-1 border-t border-slate-700/50 shrink-0 flex flex-col gap-2">
                    <button
                        onClick={handleExport}
                        disabled={!sceneReady || isExporting}
                        className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-bold py-2.5 px-4 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {isExporting ? (
                            <div className="animate-spin rounded-full h-4 w-4 border-2 border-slate-900 border-t-transparent" />
                        ) : (
                            <Download size={16} />
                        )}
                        Export .GLB
                    </button>

                    <div className="flex gap-2">
                        <button
                            onClick={handlePreviewHeightmap}
                            className="flex-1 flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-3 rounded-xl transition-colors text-xs"
                        >
                            <Eye size={14} /> 2D Preview
                        </button>
                        <button
                            onClick={handleExportHeightmap}
                            className="flex-1 flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 text-white font-bold py-2 px-3 rounded-xl transition-colors text-xs"
                        >
                            <Map size={14} /> Export PNG
                        </button>
                    </div>
                </div>
            </div>

            {/* BOTANIC GEN LINK */}
            <a
                href="https://zicore.github.io/botanic-gen/"
                target="_blank"
                rel="noopener noreferrer"
                className="absolute top-4 left-4 flex items-center gap-2.5 bg-slate-900/80 backdrop-blur-xl border border-slate-700/50 rounded-xl px-3.5 py-2.5 shadow-lg hover:bg-slate-800/90 hover:border-emerald-500/30 transition-all group"
            >
                <svg width="22" height="22" viewBox="0 0 32 32" className="shrink-0">
                    <circle cx="16" cy="16" r="14" fill="none" stroke="#34d399" strokeWidth="1.5" opacity="0.3"/>
                    <path d="M16 26 C16 26 16 14 16 8" stroke="#34d399" strokeWidth="2" strokeLinecap="round"/>
                    <path d="M16 18 C12 16 9 12 10 8 C13 10 15 14 16 16" fill="#34d399" opacity="0.7"/>
                    <path d="M16 14 C20 12 23 8 22 4 C19 6 17 10 16 12" fill="#6ee7b7" opacity="0.5"/>
                    <path d="M16 22 C13 20 10 18 8 14 C11 15 14 18 16 20" fill="#34d399" opacity="0.5"/>
                </svg>
                <div className="flex flex-col">
                    <span className="text-xs font-bold text-white group-hover:text-emerald-300 transition-colors">Botanic Gen</span>
                    <span className="text-[10px] text-slate-500">Tree Generator</span>
                </div>
            </a>

            <div className="absolute bottom-10 left-4 text-slate-400 text-xs bg-slate-900/60 px-3 py-1.5 rounded-lg backdrop-blur-md border border-slate-700/50 pointer-events-none">
                Left Click: Rotate • Right Click: Pan • Scroll: Zoom
            </div>

            {/* FOOTER */}
            <footer className="fixed bottom-0 left-0 right-0 z-40 bg-gray-900/90 backdrop-blur border-t border-white/5">
                <div className="max-w-screen-xl mx-auto px-4 py-2 flex items-center justify-between text-xs text-gray-500">
                    <span>Mountain Gen v1.0</span>
                    <div className="flex items-center gap-3">
                        <a href="https://github.com/Zicore/mountain-gen" target="_blank" rel="noopener noreferrer" className="hover:text-gray-300 transition-colors">GitHub</a>
                        <span className="text-white/10">|</span>
                        <a href="https://github.com/Zicore" target="_blank" rel="noopener noreferrer" className="hover:text-gray-300 transition-colors">@Zicore</a>
                        <span className="text-white/10">|</span>
                        <a href="https://zicore.github.io/portfolio/" target="_blank" rel="noopener noreferrer" className="hover:text-gray-300 transition-colors">Portfolio</a>
                    </div>
                </div>
            </footer>

            {/* HEIGHTMAP MODAL */}
            {showHeightmap && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4">
                    <div className="bg-slate-800 border border-slate-700 rounded-2xl p-4 shadow-2xl max-w-xl w-full flex flex-col">
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-lg font-bold text-white flex items-center gap-2">
                                <Map size={20} className="text-emerald-400" /> Heightmap ({globalParams.textureResolution}x{globalParams.textureResolution})
                            </h2>
                            <button onClick={() => setShowHeightmap(false)} className="text-slate-400 hover:text-white transition-colors">
                                <X size={20} />
                            </button>
                        </div>
                        <div className="bg-black rounded-lg overflow-hidden flex justify-center items-center p-2 border border-slate-900">
                            <img src={heightmapUrl} alt="Heightmap" className="w-full h-auto max-w-[512px] object-contain rounded" style={{ imageRendering: 'pixelated' }} />
                        </div>
                        <div className="mt-4 flex justify-end">
                            <button
                                onClick={handleExportHeightmap}
                                className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-900 font-bold py-2 px-4 rounded-xl transition-colors"
                            >
                                <Download size={16} /> Download PNG
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
}

