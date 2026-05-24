// 测试前后端编码/解码逻辑是否匹配

// 模拟前端编码
function testFrontendEncoding() {
    const testIds = [
        "https://api.chatanywhere.tech/v11111",
        "https://api.chatanywhere",
        "https://api.chatanywhere.tech/v1"
    ];

    console.log("=== 前端编码测试 ===");
    testIds.forEach(id => {
        const encodedId = encodeURIComponent(id);
        console.log(`原始ID: ${id}`);
        console.log(`编码后: ${encodedId}`);
        console.log(`请求URL: http://localhost:8000/models/${encodedId}`);
        console.log("------------------------");
    });
}

// 模拟后端解码
function testBackendDecoding() {
    // 注意：这里使用JavaScript模拟Python的urllib.parse.unquote
    // 在实际环境中，这部分应该在Python后端执行
    function unquote(str) {
        return decodeURIComponent(str.replace(/\+/g, ' '));
    }

    const testEncodedIds = [
        "https%3A%2F%2Fapi.chatanywhere.tech%2Fv11111",
        "https%3A%2F%2Fapi.chatanywhere",
        "https%3A%2F%2Fapi.chatanywhere.tech%2Fv1"
    ];

    console.log("=== 后端解码测试 ===");
    testEncodedIds.forEach(encodedId => {
        const decodedId = unquote(encodedId);
        console.log(`编码ID: ${encodedId}`);
        console.log(`解码后: ${decodedId}`);
        console.log("------------------------");
    });
}

// 运行测试
console.log("开始编码/解码测试...");
testFrontendEncoding();
testBackendDecoding();
console.log("测试完成。");

// 结论：
// 如果前端编码后的ID与后端解码后的ID能够正确匹配，
// 那么问题可能出在其他地方，如服务器路由、文件路径等。