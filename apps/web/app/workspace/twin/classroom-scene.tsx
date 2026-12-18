"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { Edges } from "@react-three/drei";
import { Component, useLayoutEffect, type ReactNode } from "react";

type Dimensions = [number, number, number];

function Block({ position, size, color }: { position: Dimensions; size: Dimensions; color: string }) {
  return (
    <mesh position={position}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.85} />
    </mesh>
  );
}

function Desk({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Block position={[0, .66, 0]} size={[1.15, .11, .55]} color="#bd9571" />
      <Block position={[-.43, .33, 0]} size={[.08, .65, .38]} color="#526477" />
      <Block position={[.43, .33, 0]} size={[.08, .65, .38]} color="#526477" />
      <Block position={[0, .35, .62]} size={[.46, .1, .42]} color="#416071" />
      <Block position={[0, .58, .82]} size={[.47, .42, .09]} color="#416071" />
      <Block position={[0, .16, .62]} size={[.3, .33, .31]} color="#293f50" />
    </group>
  );
}

function Camera({ angle }: { angle: number }) {
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    camera.position.set(10 * Math.sin(angle), 8.9, 10 * Math.cos(angle));
    camera.lookAt(0, .38, 0);
    camera.zoom = Math.min(size.width / 12.2, size.height / 9.7);
    camera.updateProjectionMatrix();
    invalidate();
  }, [angle, camera, invalidate, size.height, size.width]);
  return null;
}

const fallback = <p className="twin-fallback">3D is unavailable on this device. The matched readings are available below.</p>;

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? fallback : this.props.children; }
}

export default function ClassroomScene({ overThreshold, angle, furnished }: { furnished: boolean; overThreshold: boolean; angle: number }) {
  const floorColor = overThreshold ? "#8e491f" : "#176957";
  const edgeColor = overThreshold ? "#ffb760" : "#53e8bb";
  return (
    <div className="twin-canvas">
      <SceneBoundary>
        <Canvas orthographic camera={{ near: .1, far: 60 }} frameloop="demand" dpr={[1, 1.5]} fallback={fallback}>
          <Camera angle={angle} />
          <ambientLight intensity={1.3} />
          <directionalLight position={[-4, 8, 5]} intensity={2.5} />
          <directionalLight position={[4, 2, -6]} intensity={.65} color="#94bdeb" />

          <Block position={[0, -.39, 0]} size={[8.55, .34, 6.55]} color="#172536" />
          <mesh position={[0, -.12, 0]}>
            <boxGeometry args={[8.3, .22, 6.3]} />
            <meshStandardMaterial color={floorColor} roughness={.78} />
            <Edges color={edgeColor} />
          </mesh>
          <gridHelper args={[6, 12, "#97aeb7", "#527282"]} position={[0, .002, 0]} scale={[1.33, 1, 1]} />

          <Block position={[0, .81, -3.04]} size={[8.27, 1.64, .18]} color="#adc1cb" />
          <Block position={[-4.05, .36, .03]} size={[.18, .72, 6]} color="#778e9b" />
          <Block position={[4.05, .25, -.57]} size={[.18, .5, 4.7]} color="#607989" />
          {furnished && <>
          <Block position={[-.48, 1.07, -2.93]} size={[3.34, .86, .08]} color="#344f58" />
          <Block position={[2.51, 1.12, -2.93]} size={[1.75, .55, .07]} color="#7eaec1" />
          <Block position={[2.51, 1.12, -2.88]} size={[.045, .56, .04]} color="#b2c7ce" />
          <Block position={[-.68, .47, -2.2]} size={[2.1, .93, .68]} color="#927456" />
          <Block position={[-.68, .95, -2.2]} size={[2.22, .1, .78]} color="#c5a17c" />

          {[-2.55, -.84, .84, 2.55].map((x) =>
            [-.86, .65, 2.12].map((z) => <Desk key={`${x}:${z}`} x={x} z={z} />)
          )}
          </>}
        </Canvas>
      </SceneBoundary>
    </div>
  );
}
