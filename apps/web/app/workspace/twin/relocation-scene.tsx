"use client";

import { Canvas, useThree } from "@react-three/fiber";
import { useLayoutEffect } from "react";
import { Vector3 } from "three";

const roomPositions = { lab: -4.3, classroom: 0, library: 4.3 };

function CampusCamera() {
  const { camera, invalidate, size } = useThree();
  useLayoutEffect(() => {
    camera.position.set(1.5, 10, 13);
    camera.lookAt(0, 0, 0);
    camera.zoom = Math.min(size.width / 15.5, size.height / 7.6);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, invalidate, size.height, size.width]);
  return null;
}

function Room({ x, shade, equipment }: { x: number; shade: string; equipment: string }) {
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, -.12, 0]}>
        <boxGeometry args={[3.85, .24, 3.9]} />
        <meshStandardMaterial color={shade} />
      </mesh>
      <mesh position={[0, .42, -1.90]}>
        <boxGeometry args={[3.85, .84, .12]} />
        <meshStandardMaterial color="#9aafbd" />
      </mesh>
      <mesh position={[-1.85, .2, 0]}>
        <boxGeometry args={[.13, .4, 3.9]} />
        <meshStandardMaterial color="#597086" />
      </mesh>
      {[-1.1, 0, 1.1].map((desk) => [-.75, .55].map((depth) => (
        <group key={`${desk}:${depth}`} position={[desk, 0, depth]}>
          <mesh position={[0, .29, 0]}>
            <boxGeometry args={[.72, .13, .48]} />
            <meshStandardMaterial color="#bd9270" />
          </mesh>
          <mesh position={[0, .12, 0]}>
            <boxGeometry args={[.52, .24, .31]} />
            <meshStandardMaterial color="#53697d" />
          </mesh>
          {equipment === "lab" && (
            <mesh position={[0, .45, -.13]}>
              <boxGeometry args={[.32, .21, .045]} />
              <meshStandardMaterial color="#223c50" />
            </mesh>
          )}
        </group>
      )))}
    </group>
  );
}

export default function RelocationScene({ fromRoom, toRoom }: { fromRoom: string; toRoom: string }) {
  const from = roomPositions[fromRoom as keyof typeof roomPositions];
  const to = roomPositions[toRoom as keyof typeof roomPositions];
  return (
    <div className="relocation-canvas">
      <Canvas orthographic frameloop="demand" dpr={[1, 1.5]} fallback={<p>3D is unavailable. The move is described above.</p>}>
        <CampusCamera />
        <ambientLight intensity={1.55} />
        <directionalLight position={[-5, 9, 6]} intensity={2.5} />
        {Object.entries(roomPositions).map(([id, x]) => (
          <Room key={id} x={x} shade={id === fromRoom ? "#96551d" : id === toRoom ? "#147360" : "#344b60"} equipment={id} />
        ))}
        <arrowHelper args={[new Vector3(Math.sign(to - from), 0, 0), new Vector3(from, .22, 2.17), Math.abs(to - from), "#f6e4bc", .52, .26]} />
      </Canvas>
    </div>
  );
}
