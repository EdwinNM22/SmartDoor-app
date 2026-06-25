import { create } from "zustand";
import { axiosData } from "@/util/axiosWrapper";
import type { ApiResponse } from "@/types/api";
import type { Door } from "@/data/doors";
import type { DoorLog } from "@/data/logs";
import { withErrorHandling } from "@/util/storeUtils";

const emptyDoors = (): Door[] => [];

const emptyLogs = (): DoorLog[] => [];

interface DoorsStore {
  doors: Door[];
  logs: DoorLog[];
  isFetchingDoors: boolean;
  isCreatingDoor: boolean;
  isUpdatingDoor: boolean;

  getDoors: () => Promise<void>;
  createDoor: (data: { name: string; location?: string; deviceId: string }) => Promise<Door | null>;
  updateDoor: (id: string, data: Partial<Pick<Door, "name" | "location" | "isLocked" | "lastOpenedAt" | "deviceId">>) => Promise<Door | null>;
  unpairDoor: (id: string) => Promise<void>;
  deleteDoor: (id: string) => Promise<void>;
  applyDoorUpdate: (update: { doorId: string; isLocked?: boolean; isOnline?: boolean }) => void;
  getLogs: () => Promise<void>;
  getDoorActivity: (doorId: string) => Promise<import("@/data/logs").DoorActivityItem[]>;
  addLog: (log: DoorLog) => void;
  addCard: (doorId: string, registeredName: string, cardUid?: string) => Promise<Door | null>;
  updateCard: (doorId: string, cardId: string, registeredName: string) => Promise<Door | null>;
  removeCard: (doorId: string, cardId: string) => Promise<Door | null>;
}

export const useDoorsStore = create<DoorsStore>()((set, get) => ({
  doors: emptyDoors(),
  logs: emptyLogs(),
  isFetchingDoors: false,
  isCreatingDoor: false,
  isUpdatingDoor: false,

  getDoors: withErrorHandling(
    set,
    "isFetchingDoors",
    async () => {
      const res = (await axiosData("/doors", { method: "GET" })) as ApiResponse<Door[]>;
      set({ doors: res?.data ?? emptyDoors() });
    },
    {
      showSuccessToast: false,
      errorMessage: "Error al cargar puertas",
      retries: 2,
      retryDelay: 1000,
      onError: () => set({ doors: emptyDoors() }),
    }
  ),

  createDoor: withErrorHandling(
    set,
    "isCreatingDoor",
    async (data) => {
      const res = (await axiosData("/doors", {
        method: "POST",
        data: {
          name: data.name,
          location: data.location ?? "Por configurar",
          deviceId: data.deviceId,
        },
      })) as ApiResponse<Door>;
      const door = res?.data ?? null;
      if (door) {
        set((state) => ({ doors: [door, ...state.doors] }));
      }
      return door;
    },
    {
      showSuccessToast: true,
      successMessage: "Puerta registrada",
      errorMessage: "Error al registrar puerta",
    }
  ),

  applyDoorUpdate: (update) => {
    set((state) => ({
      doors: state.doors.map((d) => {
        if (d.id !== update.doorId) return d
        const next: Partial<Door> = {}
        if (update.isLocked !== undefined) next.isLocked = update.isLocked
        if (update.isOnline !== undefined) next.isOnline = update.isOnline
        return { ...d, ...next }
      }),
    }));
  },

  getLogs: async () => {
    const res = (await axiosData("/logs", { method: "GET" })) as ApiResponse<DoorLog[]>;
    set({ logs: res?.data ?? emptyLogs() });
  },

  getDoorActivity: async (doorId) => {
    const res = (await axiosData(`/doors/${doorId}/activity`, { method: "GET" })) as ApiResponse<
      import("@/data/logs").DoorActivityItem[]
    >;
    return res?.data ?? [];
  },

  addLog: (log) => {
    set((state) => ({ logs: [log, ...state.logs] }));
  },

  updateDoor: withErrorHandling(
    set,
    "isUpdatingDoor",
    async (id, data) => {
      const body: Record<string, unknown> = {};
      if (data.name !== undefined) body.name = data.name;
      if (data.location !== undefined) body.location = data.location;
      if (data.isLocked !== undefined) body.isLocked = data.isLocked;
      if (data.lastOpenedAt !== undefined) body.lastOpenedAt = data.lastOpenedAt;
      if (data.deviceId !== undefined) body.deviceId = data.deviceId;

      const res = (await axiosData(`/doors/${id}`, {
        method: "PUT",
        data: body,
      })) as ApiResponse<Door>;
      const door = res?.data ?? null;
      if (door) {
        set((state) => ({
          doors: state.doors.map((d) => (d.id === id ? door : d)),
        }));
      }
      return door;
    },
    {
      showSuccessToast: true,
      successMessage: "Puerta actualizada",
      errorMessage: "Error al actualizar puerta",
    }
  ),

  unpairDoor: withErrorHandling(
    set,
    "isUpdatingDoor",
    async (id) => {
      await axiosData(`/doors/${id}/unpair`, { method: "PUT" });
      set((state) => ({ doors: state.doors.filter((d) => d.id !== id) }));
    },
    {
      showSuccessToast: true,
      successMessage: "Puerta desemparejada",
      errorMessage: "Error al desemparejar puerta",
    }
  ),

  deleteDoor: withErrorHandling(
    set,
    "isUpdatingDoor",
    async (id) => {
      await axiosData(`/doors/${id}`, { method: "DELETE" });
      set((state) => ({
        doors: state.doors.filter((d) => d.id !== id),
        logs: state.logs.filter((l) => l.doorId !== id),
      }));
    },
    {
      showSuccessToast: true,
      successMessage: "Puerta eliminada",
      errorMessage: "Error al eliminar puerta",
    }
  ),

  addCard: withErrorHandling(
    set,
    "isUpdatingDoor",
    async (doorId, registeredName, cardUid) => {
      const res = (await axiosData(`/doors/${doorId}/cards`, {
        method: "POST",
        data: { registeredName, ...(cardUid ? { cardUid } : {}) },
      })) as ApiResponse<Door>;
      const door = res?.data ?? null;
      if (door) {
        set((state) => ({
          doors: state.doors.map((d) => (d.id === doorId ? door : d)),
        }));
      }
      return door;
    },
    {
      showSuccessToast: true,
      successMessage: "Tarjeta añadida",
      errorMessage: "Error al añadir tarjeta",
    }
  ),

  updateCard: withErrorHandling(
    set,
    "isUpdatingDoor",
    async (doorId, cardId, registeredName) => {
      const res = (await axiosData(`/doors/${doorId}/cards/${cardId}`, {
        method: "PUT",
        data: { registeredName },
      })) as ApiResponse<Door>;
      const door = res?.data ?? null;
      if (door) {
        set((state) => ({
          doors: state.doors.map((d) => (d.id === doorId ? door : d)),
        }));
      }
      return door;
    },
    {
      showSuccessToast: false,
      errorMessage: "Error al actualizar tarjeta",
    }
  ),

  removeCard: withErrorHandling(
    set,
    "isUpdatingDoor",
    async (doorId, cardId) => {
      const res = (await axiosData(`/doors/${doorId}/cards/${cardId}`, {
        method: "DELETE",
      })) as ApiResponse<Door>;
      const door = res?.data ?? null;
      if (door) {
        set((state) => ({
          doors: state.doors.map((d) => (d.id === doorId ? door : d)),
        }));
      }
      return door;
    },
    {
      showSuccessToast: true,
      successMessage: "Tarjeta eliminada",
      errorMessage: "Error al eliminar tarjeta",
    }
  ),
}));
