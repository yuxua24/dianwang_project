// UnderConstruction.jsx
import React from 'react';

/**
 * 将此组件保存为 UnderConstruction.jsx
 * 使用示例：在 App.jsx 中 `import UnderConstruction from './UnderConstruction'` 然后 <UnderConstruction />
 */

export default function UnderConstruction() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <h1
        role="heading"
        aria-level="1"
        className="text-6xl md:text-7xl lg:text-8xl font-extrabold text-[#00A096] text-center leading-tight p-6"
      >
        功能开发中
      </h1>
    </div>
  );
}
