#pragma once
#include "afxcmn.h"


// CDeviceDlg dialog

class CDeviceDlg : public CDialog
{
	DECLARE_DYNAMIC(CDeviceDlg)

public:
	CDeviceDlg(TCHAR* pTitle, int nDevice, int nMin=0, int nMax=100, CWnd* pParent = NULL);   // standard constructor
	virtual ~CDeviceDlg();

// Dialog Data
	enum { IDD = IDD_DEVICE };

protected:
	virtual void DoDataExchange(CDataExchange* pDX);    // DDX/DDV support

	DECLARE_MESSAGE_MAP()
public:
	CString m_szTitle;
	int m_nMin;
	int m_nMax;
	int m_nDevice;
	CSpinButtonCtrl m_spnDevice;
	int GetDevice(void) { return m_nDevice; }
	virtual BOOL OnInitDialog();
};
