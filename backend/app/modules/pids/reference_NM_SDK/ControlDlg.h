#pragma once
#include "afxcmn.h"


// CControlDlg dialog

class CControlDlg : public CDialog
{
	DECLARE_DYNAMIC(CControlDlg)

public:
	CControlDlg(int nDevice, int nControl, CWnd* pParent = NULL);   // standard constructor
	virtual ~CControlDlg();

// Dialog Data
	enum { IDD = IDD_CONTROL };

protected:
	virtual void DoDataExchange(CDataExchange* pDX);    // DDX/DDV support

	DECLARE_MESSAGE_MAP()
public:
	int m_nDevice;
	CSpinButtonCtrl m_spnDevice;
	int GetDevice(void) { return m_nDevice; }
	int m_nControl;
	CSpinButtonCtrl m_spnControl;
	int GetControl(void) { return m_nControl; }
	virtual BOOL OnInitDialog();
	afx_msg void OnBnClickedSet();
	afx_msg void OnBnClickedClear();
};
