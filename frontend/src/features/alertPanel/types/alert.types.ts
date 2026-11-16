// export type Alert = {
//   id: string;
//   title: string;
//   type: string;
//   severity: string;
//   status: string;
//   sourceDevice: string;
//   sector: string;
//   timestamp: string;
//   created_at?: string;
//   updated_at?: string;
//   location: {
//     lat: number | null;
//     lon: number | null;
//   };
//   assignedTo?: string;
//   description?: string;
//   module?: string;
//   locationName?: string;
//   source?: string;
//   alertType?: string;
//   cameraId?: string;
//   providerCameraId?: string;
//   other?: Record<string, any>;
  
//   assigned_user?: {
//     id: string;
//     username: string;
//     email: string;
//     is_active: boolean;
//   } | null;
  
// };



export type AssignedUser = {
  id: string;
  username: string;
  email: string;
  is_active: boolean;
};

export type Alert = {
  id: string;
  title: string;
  type: string;
  severity: string;
  status: string;
  sourceDevice: string;
  sector: string;
  timestamp: string;
  created_at?: string;
  updated_at?: string;

  location: {
    lat: number | null;
    lon: number | null;
  };

  // Display names of assigned users
  assignedTo?: string;

  // Multiple assigned users
  assigned_users?: AssignedUser[];

  description?: string;
  module?: string;
  locationName?: string;
  source?: string;
  alertType?: string;
  cameraId?: string;
  providerCameraId?: string;
  other?: Record<string, any>;
};
