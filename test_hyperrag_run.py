import asyncio
import os
from hyperrag.hyperrag import HyperRAG
from config_temp import LLM_BASE_URL, LLM_API_KEY, LLM_MODEL, EMB_BASE_URL, EMB_API_KEY, EMB_MODEL, EMB_DIM
import numpy as np

# 我们用字典覆盖一下你的配置
my_config = {
    "llm_model_name": LLM_MODEL,
    "llm_model_kwargs": {
        "base_url": LLM_BASE_URL,
        "api_key": LLM_API_KEY
    },
    "working_dir": "./test_run_output" # 独立缓存文件夹
}

async def main():
    print("Initializing HyperRAG...")
    # 实例化 (这里底层会用你改过的 1024维 的 openai_embedding)
    rag = HyperRAG(**my_config)
    
    # 我直接把小说内容写在文本里了，你也可以替换成 open("你的文件.txt", "r").read()
    test_text = """
    Scrooge was a very grumpy and wealthy business man who lived alone in London. 
    His former partner, Jacob Marley, had died seven years prior to the events of the story.
    On Christmas Eve, Scrooge was visited by the ghost of Marley. 
    Marley warned Scrooge that he must change his ways or face terrible consequences in the afterlife.
    """
    
    print("Running Insert... (This will call Zhipu API)")
    # 使用 ainsert 支持异步，直接把长字符串喂给它，相当于读了 txt
    await rag.ainsert(test_text)
    
    print("Successfully built Knowledge Graph! Check ./test_run_output folder.")

if __name__ == "__main__":
    asyncio.run(main())
