/**
 * HomeScreen.js
 * Canvas list — create, rename, delete, open canvases.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  TextInput, Alert, StatusBar, SafeAreaView,
} from 'react-native';
import * as canvasStore from '../stores/canvasStore';
import usePremium from '../hooks/usePremium';
import { CANVAS_BG } from '../config/theme';

const BG        = CANVAS_BG;
const CARD_BG   = '#fff';
const DARK      = '#1a1a2e';
const ACCENT    = '#4a90d9';
const MUTED     = '#9e9e9e';

function formatDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function CanvasCard({ canvas, onOpen, onRename, onDelete }) {
  return (
    <TouchableOpacity style={styles.card} onPress={() => onOpen(canvas.id)} activeOpacity={0.75}>
      {/* Preview placeholder */}
      <View style={styles.preview}>
        <Text style={styles.previewIcon}>🎨</Text>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardName} numberOfLines={1}>{canvas.name}</Text>
        <Text style={styles.cardDate}>
          {canvas.updatedAt ? `Edited ${formatDate(canvas.updatedAt)}` : `Created ${formatDate(canvas.createdAt)}`}
        </Text>
      </View>
      <View style={styles.cardActions}>
        <TouchableOpacity onPress={() => onRename(canvas)} style={styles.iconBtn}>
          <Text style={styles.iconTxt}>✏️</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onDelete(canvas)} style={styles.iconBtn}>
          <Text style={styles.iconTxt}>🗑</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
}

export default function HomeScreen({ onOpenCanvas }) {
  const isPremium = usePremium();
  const [canvases, setCanvases] = useState(canvasStore.getCanvasList());
  const [renaming, setRenaming] = useState(null); // { id, name }
  const [newName,  setNewName]  = useState('');

  useEffect(() => {
    const unsub = canvasStore.subscribe(() => {
      setCanvases([...canvasStore.getCanvasList()]);
    });
    return unsub;
  }, []);

  const handleCreate = useCallback(async () => {
    if (!isPremium && canvases.length >= 1) {
      Alert.alert('Premium Feature', 'Multiple canvases require Premium. Unlock for $1.99 to create unlimited canvases.');
      return;
    }
    const id = await canvasStore.createCanvas(`Canvas ${canvases.length + 1}`);
    await canvasStore.switchCanvas(id);
    onOpenCanvas(id);
  }, [canvases.length, onOpenCanvas, isPremium]);

  const handleOpen = useCallback(async (id) => {
    await canvasStore.switchCanvas(id);
    onOpenCanvas(id);
  }, [onOpenCanvas]);

  const handleRenameStart = useCallback((canvas) => {
    setRenaming(canvas);
    setNewName(canvas.name);
  }, []);

  const handleRenameConfirm = useCallback(async () => {
    if (!renaming) return;
    const trimmed = newName.trim();
    if (trimmed.length > 0) {
      await canvasStore.renameCanvas(renaming.id, trimmed);
    }
    setRenaming(null);
  }, [renaming, newName]);

  const handleDelete = useCallback((canvas) => {
    Alert.alert(
      `Delete "${canvas.name}"?`,
      'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: () => canvasStore.deleteCanvas(canvas.id),
        },
      ]
    );
  }, []);

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={BG} />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>InfinitePad</Text>
        <TouchableOpacity style={styles.newBtn} onPress={handleCreate} activeOpacity={0.8}>
          <Text style={styles.newBtnTxt}>{!isPremium && canvases.length >= 1 ? '+ New *' : '+ New'}</Text>
        </TouchableOpacity>
      </View>

      {/* Canvas list */}
      {canvases.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>🖊</Text>
          <Text style={styles.emptyTitle}>No canvases yet</Text>
          <Text style={styles.emptySubtitle}>Tap "+ New" to create your first canvas</Text>
        </View>
      ) : (
        <FlatList
          data={canvases}
          keyExtractor={c => c.id}
          renderItem={({ item }) => (
            <CanvasCard
              canvas={item}
              onOpen={handleOpen}
              onRename={handleRenameStart}
              onDelete={handleDelete}
            />
          )}
          contentContainerStyle={styles.list}
        />
      )}

      {/* Rename modal */}
      {renaming && (
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Rename Canvas</Text>
            <TextInput
              style={styles.modalInput}
              value={newName}
              onChangeText={setNewName}
              autoFocus
              selectTextOnFocus
              maxLength={40}
              onSubmitEditing={handleRenameConfirm}
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity onPress={() => setRenaming(null)} style={styles.modalBtn}>
                <Text style={styles.modalBtnTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleRenameConfirm} style={[styles.modalBtn, styles.modalBtnPrimary]}>
                <Text style={[styles.modalBtnTxt, { color: '#fff' }]}>Rename</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.07)',
  },
  title: { fontSize: 26, fontWeight: '700', color: DARK, letterSpacing: -0.5 },
  newBtn: {
    backgroundColor: ACCENT,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 12,
  },
  newBtnTxt: { color: '#fff', fontWeight: '600', fontSize: 15 },

  list: { padding: 16 },
  card: {
    backgroundColor: CARD_BG,
    borderRadius: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  preview: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#f0ebe0',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  previewIcon: { fontSize: 26 },
  cardBody: { flex: 1 },
  cardName: { fontSize: 16, fontWeight: '600', color: DARK, marginBottom: 3 },
  cardDate: { fontSize: 12, color: MUTED },
  cardActions: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: { padding: 8, marginLeft: 2 },
  iconTxt: { fontSize: 18 },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  emptyIcon: { fontSize: 56, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '600', color: DARK, marginBottom: 8 },
  emptySubtitle: { fontSize: 14, color: MUTED, textAlign: 'center' },

  // Rename modal
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modal: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 24,
    width: '82%',
    elevation: 24,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: DARK, marginBottom: 16 },
  modalInput: {
    borderWidth: 1.5,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    color: DARK,
    marginBottom: 20,
  },
  modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#f0f0f0',
  },
  modalBtnPrimary: { backgroundColor: ACCENT },
  modalBtnTxt: { fontSize: 15, fontWeight: '600', color: DARK },
});
