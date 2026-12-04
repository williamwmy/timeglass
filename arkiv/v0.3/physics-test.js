import Matter from 'matter-js';

// Test if Matter.js loads correctly
console.log('Matter.js loaded:', Matter);
console.log('Engine available:', Matter.Engine);

export function testPhysics() {
  try {
    const engine = Matter.Engine.create();
    console.log('Physics engine created successfully:', engine);
    return true;
  } catch (error) {
    console.error('Physics engine failed to create:', error);
    return false;
  }
}