import { describe, expect, it } from 'vitest';
import type { PageSchema } from '../../types';
import {
  createEditorState,
  editorReducer,
  isDirty,
} from './editor-reducer';
import { setNodeProp } from './schema-ops';

function schema(text = 'A'): PageSchema {
  return {
    version: '1.0.0',
    componentsMap: [],
    componentsTree: [
      {
        id: 'root',
        componentName: 'Page',
        props: {},
        children: [
          { id: 'btn-1', componentName: 'Button', props: { text }, children: [] },
        ],
      },
    ],
  };
}

describe('editorReducer', () => {
  it('初始选中根节点，保存后不脏', () => {
    const state = createEditorState(schema());
    expect(state.selectedId).toBe('root');
    expect(isDirty(state)).toBe(false);
  });

  it('APPLY 产生新 schema、可撤销/重做，并清空 future', () => {
    const s0 = schema();
    let state = createEditorState(s0);
    const s1 = setNodeProp(s0, 'btn-1', 'text', 'B');
    state = editorReducer(state, { type: 'APPLY', schema: s1 });
    expect(isDirty(state)).toBe(true);
    expect(state.past).toHaveLength(1);

    state = editorReducer(state, { type: 'UNDO' });
    expect(state.schema).toBe(s0);
    expect(isDirty(state)).toBe(false);
    expect(state.future).toHaveLength(1);

    state = editorReducer(state, { type: 'REDO' });
    expect(state.schema).toBe(s1);
    expect(state.future).toHaveLength(0);

    // 新操作清空 future
    state = editorReducer(state, { type: 'UNDO' });
    state = editorReducer(state, {
      type: 'APPLY',
      schema: setNodeProp(s0, 'btn-1', 'text', 'C'),
    });
    expect(state.future).toHaveLength(0);
  });

  it('连续输入合并历史，只产生一个撤销点', () => {
    const s0 = schema();
    let state = createEditorState(s0);
    const s1 = setNodeProp(s0, 'btn-1', 'text', 'AB');
    const s2 = setNodeProp(s1, 'btn-1', 'text', 'ABC');
    state = editorReducer(state, {
      type: 'APPLY',
      schema: s1,
      historyKey: 'btn-1:text',
      now: 1000,
    });
    state = editorReducer(state, {
      type: 'APPLY',
      schema: s2,
      historyKey: 'btn-1:text',
      now: 1200,
    });
    expect(state.past).toHaveLength(1);
    state = editorReducer(state, { type: 'UNDO' });
    expect(state.schema).toBe(s0);
  });

  it('超过合并窗口后再次编辑会新建撤销点', () => {
    const s0 = schema();
    let state = createEditorState(s0);
    const s1 = setNodeProp(s0, 'btn-1', 'text', 'AB');
    const s2 = setNodeProp(s1, 'btn-1', 'text', 'ABC');
    state = editorReducer(state, {
      type: 'APPLY',
      schema: s1,
      historyKey: 'btn-1:text',
      now: 1000,
    });
    state = editorReducer(state, {
      type: 'APPLY',
      schema: s2,
      historyKey: 'btn-1:text',
      now: 5000,
    });
    expect(state.past).toHaveLength(2);
  });

  it('删除选中节点后选中回退到根节点', () => {
    const s0 = schema();
    let state = createEditorState(s0);
    state = editorReducer(state, { type: 'SELECT', id: 'btn-1' });
    const s1 = schema();
    s1.componentsTree![0].children = [];
    state = editorReducer(state, { type: 'APPLY', schema: s1 });
    expect(state.selectedId).toBe('root');
  });

  it('SAVE 状态流转：成功更新 savedSchema，失败保留脏标记', () => {
    const s0 = schema();
    let state = createEditorState(s0);
    const s1 = setNodeProp(s0, 'btn-1', 'text', 'B');
    state = editorReducer(state, { type: 'APPLY', schema: s1 });
    state = editorReducer(state, { type: 'SAVE_START' });
    expect(state.saving).toBe(true);
    state = editorReducer(state, { type: 'SAVE_ERROR', message: 'boom' });
    expect(state.saving).toBe(false);
    expect(state.saveError).toBe('boom');
    expect(isDirty(state)).toBe(true);

    state = editorReducer(state, { type: 'SAVE_START' });
    state = editorReducer(state, { type: 'SAVE_SUCCESS', savedSchema: s1 });
    expect(state.saving).toBe(false);
    expect(isDirty(state)).toBe(false);
  });
});
